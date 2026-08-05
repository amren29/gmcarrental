<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use App\Models\Vehicle;
use App\Services\BookingService;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class BookingController extends Controller
{
    public function __construct(private readonly BookingService $bookingService)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $bookings = Booking::query()
            ->with(['vehicle', 'pickupLocation', 'returnLocation', 'drivers'])
            ->where('user_id', $request->user()->id)
            ->latest()
            ->paginate(10);

        return response()->json([
            'success' => true,
            'data' => $bookings->items(),
            'meta' => [
                'total' => $bookings->total(),
                'page' => $bookings->currentPage(),
                'limit' => $bookings->perPage(),
                'total_pages' => $bookings->lastPage(),
            ],
            'message' => null,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'vehicle_id' => ['required', 'exists:vehicles,id'],
            'pickup_location_id' => ['required', 'exists:locations,id'],
            'return_location_id' => ['required', 'exists:locations,id'],
            'pickup_date' => ['required', 'date', 'after_or_equal:today'],
            'pickup_time' => ['required', 'date_format:H:i'],
            'return_date' => ['required', 'date', 'after:pickup_date'],
            'return_time' => ['required', 'date_format:H:i'],
            'add_ons' => ['nullable', 'array'],
            'coupon_code' => ['nullable', 'string'],
            'driver' => ['required', 'array'],
            'driver.full_name' => ['required', 'string'],
            'driver.email' => ['required', 'email'],
            'driver.phone' => ['required', 'string'],
            'driver.license_number' => ['required', 'string'],
            'driver.license_expiry' => ['required', 'date'],
            'driver.license_country' => ['required', 'string'],
            'driver.date_of_birth' => ['required', 'date'],
        ]);

        $booking = $this->bookingService->create($validated, $request->user());

        return response()->json([
            'success' => true,
            'data' => $booking->load(['vehicle', 'drivers']),
            'message' => 'Booking created successfully',
        ], 201);
    }

    public function show(Booking $booking): JsonResponse
    {
        $this->authorize('view', $booking);

        return response()->json([
            'success' => true,
            'data' => $booking->load(['vehicle', 'pickupLocation', 'returnLocation', 'drivers']),
            'message' => null,
        ]);
    }

    public function cancel(Booking $booking): JsonResponse
    {
        $this->authorize('cancel', $booking);
        $booking->cancel();

        return response()->json([
            'success' => true,
            'data' => $booking,
            'message' => 'Booking cancelled successfully',
        ]);
    }

    // Admin actions
    public function confirm(Booking $booking): JsonResponse
    {
        $booking->confirm();
        return response()->json(['success' => true, 'data' => $booking, 'message' => 'Booking confirmed']);
    }

    public function reject(Request $request, Booking $booking): JsonResponse
    {
        $booking->reject($request->input('reason'));
        return response()->json(['success' => true, 'data' => $booking, 'message' => 'Booking rejected']);
    }
}

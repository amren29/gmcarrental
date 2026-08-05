<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Vehicle;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;

class VehicleController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Vehicle::query()->available();

        // Filters
        if ($request->filled('category')) {
            $query->whereIn('category', (array) $request->category);
        }
        if ($request->filled('transmission')) {
            $query->whereIn('transmission', (array) $request->transmission);
        }
        if ($request->filled('fuel_type')) {
            $query->whereIn('fuel_type', (array) $request->fuel_type);
        }
        if ($request->filled('price_min')) {
            $query->where('daily_price', '>=', $request->price_min);
        }
        if ($request->filled('price_max')) {
            $query->where('daily_price', '<=', $request->price_max);
        }
        if ($request->boolean('free_cancellation')) {
            $query->where('free_cancellation', true);
        }
        if ($request->boolean('unlimited_mileage')) {
            $query->where('unlimited_mileage', true);
        }
        if ($request->boolean('instant_confirmation')) {
            $query->where('instant_confirmation', true);
        }

        // Sorting
        match ($request->get('sort_by', 'recommended')) {
            'price_asc' => $query->orderBy('daily_price'),
            'price_desc' => $query->orderByDesc('daily_price'),
            'rating' => $query->orderByDesc('rating'),
            default => $query->orderByDesc('rating'),
        };

        $vehicles = $query->paginate($request->get('per_page', 12));

        return response()->json([
            'success' => true,
            'data' => $vehicles->items(),
            'message' => null,
            'meta' => [
                'total' => $vehicles->total(),
                'page' => $vehicles->currentPage(),
                'limit' => $vehicles->perPage(),
                'total_pages' => $vehicles->lastPage(),
            ],
        ]);
    }

    public function show(Vehicle $vehicle): JsonResponse
    {
        $vehicle->load('reviews');

        return response()->json([
            'success' => true,
            'data' => $vehicle,
            'message' => null,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'brand' => ['required', 'string'],
            'model' => ['required', 'string'],
            'year' => ['required', 'integer', 'min:2000', 'max:2030'],
            'category' => ['required', 'in:mini,economy,sedan,suv,mpv,luxury,van'],
            'transmission' => ['required', 'in:automatic,manual'],
            'fuel_type' => ['required', 'in:petrol,diesel,hybrid,electric'],
            'seats' => ['required', 'integer', 'min:2', 'max:15'],
            'daily_price' => ['required', 'numeric', 'min:0'],
            'deposit' => ['required', 'numeric', 'min:0'],
        ]);

        $vehicle = Vehicle::create($validated);

        return response()->json([
            'success' => true,
            'data' => $vehicle,
            'message' => 'Vehicle created successfully',
        ], 201);
    }

    public function update(Request $request, Vehicle $vehicle): JsonResponse
    {
        $vehicle->update($request->validated());

        return response()->json([
            'success' => true,
            'data' => $vehicle,
            'message' => 'Vehicle updated successfully',
        ]);
    }

    public function destroy(Vehicle $vehicle): JsonResponse
    {
        $vehicle->delete();

        return response()->json([
            'success' => true,
            'data' => null,
            'message' => 'Vehicle deleted successfully',
        ]);
    }
}

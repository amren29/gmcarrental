<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\BookingDriver;
use App\Models\Coupon;
use App\Models\User;
use App\Models\Vehicle;
use Carbon\Carbon;

class BookingService
{
    public function create(array $data, User $user): Booking
    {
        $vehicle = Vehicle::findOrFail($data['vehicle_id']);

        $pickupDate = Carbon::parse($data['pickup_date']);
        $returnDate = Carbon::parse($data['return_date']);
        $days = max(1, $returnDate->diffInDays($pickupDate));

        $dailyRate = $vehicle->daily_price;
        $addOnsTotal = $this->calculateAddOnsTotal($data['add_ons'] ?? [], $days);
        $subtotal = $dailyRate * $days;

        $discount = 0;
        if (!empty($data['coupon_code'])) {
            $coupon = Coupon::where('code', $data['coupon_code'])->active()->first();
            if ($coupon) {
                $discount = $this->applyCoupon($coupon, $subtotal + $addOnsTotal);
            }
        }

        $taxableAmount = $subtotal + $addOnsTotal - $discount;
        $tax = $taxableAmount * 0.06; // SST 6%
        $total = $taxableAmount + $tax;

        $booking = Booking::create([
            'user_id' => $user->id,
            'vehicle_id' => $vehicle->id,
            'pickup_location_id' => $data['pickup_location_id'],
            'return_location_id' => $data['return_location_id'],
            'pickup_date' => $data['pickup_date'],
            'pickup_time' => $data['pickup_time'],
            'return_date' => $data['return_date'],
            'return_time' => $data['return_time'],
            'days' => $days,
            'add_ons' => $data['add_ons'] ?? [],
            'daily_rate' => $dailyRate,
            'add_ons_total' => $addOnsTotal,
            'subtotal' => $subtotal,
            'tax' => $tax,
            'deposit' => $vehicle->deposit,
            'total' => $total,
            'discount' => $discount,
            'coupon_code' => $data['coupon_code'] ?? null,
            'status' => 'pending',
            'payment_status' => 'pending',
        ]);

        BookingDriver::create([
            'booking_id' => $booking->id,
            'is_primary' => true,
            ...$data['driver'],
        ]);

        return $booking;
    }

    private function calculateAddOnsTotal(array $addOns, int $days): float
    {
        $addOnPrices = [
            'a1' => 15, // Child Seat
            'a2' => 20, // GPS
            'a3' => 25, // WiFi
            'a4' => 30, // Additional Driver
            'a5' => 45, // Full Insurance
            'a6' => 20, // Cooler Box
        ];

        return collect($addOns)->sum(fn ($id) => ($addOnPrices[$id] ?? 0) * $days);
    }

    private function applyCoupon(Coupon $coupon, float $amount): float
    {
        if ($coupon->discount_type === 'percent') {
            return $amount * ($coupon->discount_value / 100);
        }
        return min($coupon->discount_value, $amount);
    }
}

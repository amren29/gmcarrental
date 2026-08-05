<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Vehicle extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'brand', 'model', 'year', 'category', 'transmission', 'fuel_type',
        'seats', 'doors', 'luggage', 'mileage', 'air_conditioning',
        'daily_price', 'weekly_price', 'monthly_price', 'deposit',
        'description', 'features', 'images', 'rating', 'review_count',
        'supplier', 'status', 'free_cancellation', 'unlimited_mileage',
        'instant_confirmation', 'pickup_locations', 'plate_number', 'color',
    ];

    protected $casts = [
        'features' => 'array',
        'images' => 'array',
        'pickup_locations' => 'array',
        'air_conditioning' => 'boolean',
        'free_cancellation' => 'boolean',
        'unlimited_mileage' => 'boolean',
        'instant_confirmation' => 'boolean',
        'daily_price' => 'decimal:2',
        'weekly_price' => 'decimal:2',
        'monthly_price' => 'decimal:2',
        'deposit' => 'decimal:2',
        'rating' => 'decimal:2',
    ];

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class);
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(Review::class);
    }

    public function pricingRules(): HasMany
    {
        return $this->hasMany(PricingRule::class);
    }

    public function scopeAvailable($query)
    {
        return $query->where('status', 'available');
    }

    public function scopeByCategory($query, string $category)
    {
        return $query->where('category', $category);
    }
}

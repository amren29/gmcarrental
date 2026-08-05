<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BookingController;
use App\Http\Controllers\Api\VehicleController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
*/

// Public routes
Route::prefix('v1')->group(function () {

    // Auth
    Route::prefix('auth')->group(function () {
        Route::post('register', [AuthController::class, 'register']);
        Route::post('login', [AuthController::class, 'login']);
        Route::post('forgot-password', [AuthController::class, 'forgotPassword']);
    });

    // Vehicles (public)
    Route::get('vehicles', [VehicleController::class, 'index']);
    Route::get('vehicles/{vehicle}', [VehicleController::class, 'show']);

    // Locations
    Route::get('locations', [\App\Http\Controllers\Api\LocationController::class, 'index']);

    // Protected routes
    Route::middleware('auth:sanctum')->group(function () {

        // Auth
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('auth/me', [AuthController::class, 'me']);

        // Bookings (customer)
        Route::get('bookings', [BookingController::class, 'index']);
        Route::post('bookings', [BookingController::class, 'store']);
        Route::get('bookings/{booking}', [BookingController::class, 'show']);
        Route::post('bookings/{booking}/cancel', [BookingController::class, 'cancel']);

        // Admin routes
        Route::middleware('role:super-admin|manager|staff')->prefix('admin')->group(function () {

            // Vehicle management
            Route::post('vehicles', [VehicleController::class, 'store']);
            Route::put('vehicles/{vehicle}', [VehicleController::class, 'update']);
            Route::delete('vehicles/{vehicle}', [VehicleController::class, 'destroy']);

            // Booking management
            Route::get('bookings', [\App\Http\Controllers\Api\Admin\AdminBookingController::class, 'index']);
            Route::post('bookings/{booking}/confirm', [BookingController::class, 'confirm']);
            Route::post('bookings/{booking}/reject', [BookingController::class, 'reject']);

            // Customer management
            Route::get('customers', [\App\Http\Controllers\Api\Admin\AdminCustomerController::class, 'index']);

            // Dashboard stats
            Route::get('dashboard/stats', [\App\Http\Controllers\Api\Admin\DashboardController::class, 'stats']);
            Route::get('dashboard/revenue', [\App\Http\Controllers\Api\Admin\DashboardController::class, 'revenue']);
        });
    });
});

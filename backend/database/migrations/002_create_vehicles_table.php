<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('vehicles', function (Blueprint $table) {
            $table->id();
            $table->string('brand');
            $table->string('model');
            $table->year('year');
            $table->enum('category', ['mini', 'economy', 'sedan', 'suv', 'mpv', 'luxury', 'van']);
            $table->enum('transmission', ['automatic', 'manual']);
            $table->enum('fuel_type', ['petrol', 'diesel', 'hybrid', 'electric']);
            $table->unsignedTinyInteger('seats')->default(5);
            $table->unsignedTinyInteger('doors')->default(4);
            $table->unsignedTinyInteger('luggage')->default(2);
            $table->string('mileage')->default('unlimited');
            $table->boolean('air_conditioning')->default(true);
            $table->decimal('daily_price', 10, 2);
            $table->decimal('weekly_price', 10, 2)->nullable();
            $table->decimal('monthly_price', 10, 2)->nullable();
            $table->decimal('deposit', 10, 2)->default(0);
            $table->text('description')->nullable();
            $table->json('features')->nullable();
            $table->json('images')->nullable();
            $table->decimal('rating', 3, 2)->default(0);
            $table->unsignedInteger('review_count')->default(0);
            $table->string('supplier')->default('GM Car Rental');
            $table->enum('status', ['available', 'rented', 'maintenance', 'inactive'])->default('available');
            $table->boolean('free_cancellation')->default(true);
            $table->boolean('unlimited_mileage')->default(true);
            $table->boolean('instant_confirmation')->default(true);
            $table->json('pickup_locations')->nullable();
            $table->string('plate_number')->unique()->nullable();
            $table->string('color')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vehicles');
    }
};

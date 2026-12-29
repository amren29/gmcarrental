export type VehicleCategory =
  | "mini"
  | "economy"
  | "sedan"
  | "suv"
  | "mpv"
  | "luxury"
  | "van";

export type FuelType = "petrol" | "diesel" | "hybrid" | "electric";
export type TransmissionType = "automatic" | "manual";
export type VehicleStatus = "available" | "rented" | "maintenance" | "inactive";

export interface Vehicle {
  id: string;
  brand: string;
  model: string;
  year: number;
  category: VehicleCategory;
  transmission: TransmissionType;
  fuelType: FuelType;
  seats: number;
  doors: number;
  luggage: number;
  mileage: string; // "unlimited" | "500km/day"
  airConditioning: boolean;
  dailyPrice: number;
  weeklyPrice: number;
  monthlyPrice: number;
  deposit: number;
  description: string;
  features: string[];
  images: string[];
  rating: number;
  reviewCount: number;
  supplier: string;
  status: VehicleStatus;
  freeCancellation: boolean;
  unlimitedMileage: boolean;
  instantConfirmation: boolean;
  pickupLocations: string[];
}

export interface SearchParams {
  pickupLocation: string;
  returnLocation: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  driverAge: number;
  licenseCountry: string;
}

export interface FilterParams {
  category?: VehicleCategory[];
  transmission?: TransmissionType[];
  fuelType?: FuelType[];
  seats?: number[];
  priceMin?: number;
  priceMax?: number;
  brand?: string[];
  freeCancellation?: boolean;
  unlimitedMileage?: boolean;
  instantConfirmation?: boolean;
  airConditioning?: boolean;
  sortBy?: "price_asc" | "price_desc" | "rating" | "popularity";
}

export interface AddOn {
  id: string;
  name: string;
  description: string;
  pricePerDay: number;
  icon: string;
  selected?: boolean;
}

export interface BookingDriver {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  licenseNumber: string;
  licenseExpiry: string;
  licenseCountry: string;
  dateOfBirth: string;
}

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "active"
  | "completed"
  | "cancelled"
  | "rejected";

export type PaymentStatus = "pending" | "paid" | "refunded" | "failed";

export interface Booking {
  id: string;
  bookingRef: string;
  vehicle: Vehicle;
  driver: BookingDriver;
  pickupLocation: string;
  returnLocation: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
  days: number;
  addOns: AddOn[];
  dailyRate: number;
  addOnsTotal: number;
  subtotal: number;
  tax: number;
  deposit: number;
  total: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Review {
  id: string;
  vehicleId: string;
  customerName: string;
  customerAvatar?: string;
  rating: number;
  comment: string;
  date: string;
  helpful: number;
  verified: boolean;
}

export interface Location {
  id: string;
  name: string;
  type: "city" | "airport" | "station" | "hotel";
  address: string;
  city: string;
  coordinates?: { lat: number; lng: number };
  airportPickupFee?: number;
  operatingHours: string;
  pickupFee?: number;
  returnFee?: number;
  active?: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar?: string;
  role: "customer" | "admin" | "manager" | "staff" | "support";
  createdAt: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error";
  read: boolean;
  createdAt: string;
}

export interface PricingRule {
  id: string;
  vehicleId?: string;
  category?: VehicleCategory;
  type: "daily" | "weekend" | "holiday" | "seasonal";
  startDate?: string;
  endDate?: string;
  price: number;
  discountPercent?: number;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  minBookingDays?: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  active: boolean;
}

export interface DashboardStats {
  todayRevenue: number;
  monthlyRevenue: number;
  activeBookings: number;
  pendingBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  totalVehicles: number;
  totalCustomers: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string | null;
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

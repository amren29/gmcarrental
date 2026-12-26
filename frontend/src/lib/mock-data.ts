import type { Review, Booking, DashboardStats } from "@/types";
import { VEHICLES } from "./catalogue";
export { VEHICLES, LOCATIONS, ADD_ONS } from "./catalogue";

// Fixtures only for the retired demo pages.
export const REVIEWS: Review[] = [
  { id: "r1", vehicleId: "v1", customerName: "Ahmad Razif", rating: 5, comment: "Excellent service! The car was in perfect condition and pickup was seamless. Will definitely rent again.", date: "2024-12-15", helpful: 12, verified: true },
  { id: "r2", vehicleId: "v1", customerName: "Sarah Lim", rating: 4, comment: "Great experience overall. Car was clean and well-maintained. Staff were very helpful.", date: "2024-12-10", helpful: 8, verified: true },
  { id: "r3", vehicleId: "v2", customerName: "Rajesh Kumar", rating: 5, comment: "The CR-V was amazing! Very comfortable for our family road trip. The hybrid system saved us a lot on fuel.", date: "2024-12-08", helpful: 15, verified: true },
  { id: "r4", vehicleId: "v4", customerName: "Tan Wei Ming", rating: 5, comment: "Pure luxury! The BMW was in pristine condition. Made our anniversary trip extra special. Worth every ringgit.", date: "2024-12-05", helpful: 20, verified: true },
  { id: "r5", vehicleId: "v3", customerName: "Nurul Ain", rating: 5, comment: "Perfect city car! Easy to drive and park. Very affordable too. Highly recommended!", date: "2024-12-01", helpful: 6, verified: true },
];

export const MOCK_BOOKINGS: Booking[] = [
  {
    id: "b1",
    bookingRef: "GM-ABC1234",
    vehicle: VEHICLES[0],
    driver: { fullName: "Ahmad Razif", email: "ahmad@email.com", phone: "+60123456789", address: "Kota Kinabalu", licenseNumber: "D1234567", licenseExpiry: "2027-06-30", licenseCountry: "Malaysia", dateOfBirth: "1990-05-15" },
    pickupLocation: "Kota Kinabalu International Airport (KKIA)",
    returnLocation: "Kota Kinabalu International Airport (KKIA)",
    pickupDate: "2025-01-10",
    pickupTime: "10:00",
    returnDate: "2025-01-15",
    returnTime: "10:00",
    days: 5,
    addOns: [],
    dailyRate: 120,
    addOnsTotal: 0,
    subtotal: 600,
    tax: 36,
    deposit: 300,
    total: 636,
    status: "confirmed",
    paymentStatus: "paid",
    paymentMethod: "FPX",
    createdAt: "2025-01-05T10:00:00Z",
    updatedAt: "2025-01-05T10:30:00Z",
  },
];

export const DASHBOARD_STATS: DashboardStats = {
  todayRevenue: 4850,
  monthlyRevenue: 87200,
  activeBookings: 23,
  pendingBookings: 8,
  completedBookings: 312,
  cancelledBookings: 14,
  totalVehicles: 45,
  totalCustomers: 1847,
};

export const REVENUE_DATA = [
  { month: "Jul", revenue: 52000 },
  { month: "Aug", revenue: 61000 },
  { month: "Sep", revenue: 58000 },
  { month: "Oct", revenue: 71000 },
  { month: "Nov", revenue: 68000 },
  { month: "Dec", revenue: 87200 },
];

export const BOOKING_TREND_DATA = [
  { month: "Jul", bookings: 98 },
  { month: "Aug", bookings: 112 },
  { month: "Sep", bookings: 105 },
  { month: "Oct", bookings: 134 },
  { month: "Nov", bookings: 128 },
  { month: "Dec", bookings: 157 },
];

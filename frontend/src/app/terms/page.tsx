export const metadata = { title: "Terms & Conditions" };
export default function TermsPage() {
  return (
    <div className="pt-16 min-h-screen bg-slate-50">
      <div className="bg-gradient-to-r from-blue-600 to-blue-800 py-12">
        <div className="max-w-4xl mx-auto px-4 text-white">
          <h1 className="text-4xl font-black mb-2">Terms & Conditions</h1>
          <p className="text-blue-200">Last updated: 1 January 2025</p>
        </div>
      </div>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-2xl border border-slate-100 p-8">
          {[
            { title: "1. Eligibility", content: "Renters must be at least 21 years old (23 for luxury vehicles) with a valid driving license held for at least 1 year. A valid IC or passport is required." },
            { title: "2. Booking & Payment", content: "Full payment is required at the time of booking. The deposit is collected at vehicle pickup and refunded within 3-5 business days upon return, subject to vehicle condition." },
            { title: "3. Vehicle Use", content: "Vehicles may only be driven within Malaysia unless prior written consent is obtained. Off-road use is strictly prohibited unless renting an approved 4WD vehicle." },
            { title: "4. Fuel Policy", content: "Vehicles are provided with a full tank and must be returned with a full tank. A fuel surcharge of RM50 plus actual fuel cost will be applied for vehicles returned with insufficient fuel." },
            { title: "5. Damage & Insurance", content: "The renter is responsible for any damage to the vehicle during the rental period. Basic third-party liability insurance is included. Zero-excess insurance is available as an add-on." },
            { title: "6. Cancellation Policy", content: "Free cancellation is available up to 48 hours before the scheduled pickup time. Cancellations made within 48 hours will be charged 50% of the rental fee. No-shows will be charged in full." },
            { title: "7. Late Return", content: "Returns beyond 1 hour past the agreed return time will be charged at the applicable daily rate, prorated." },
            { title: "8. Governing Law", content: "These terms are governed by Malaysian law. Any disputes shall be subject to the exclusive jurisdiction of Malaysian courts." },
          ].map(({ title, content }) => (
            <div key={title} className="mb-8 pb-8 border-b border-slate-100 last:border-0 last:mb-0 last:pb-0">
              <h2 className="text-xl font-bold text-slate-900 mb-3">{title}</h2>
              <p className="text-slate-600 leading-relaxed">{content}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

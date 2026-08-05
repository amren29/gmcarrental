export const metadata = { title: "Privacy Policy" };
export default function PrivacyPage() {
  return (
    <div className="pt-16 min-h-screen bg-slate-50">
      <div className="bg-gradient-to-r from-blue-600 to-blue-800 py-12">
        <div className="max-w-4xl mx-auto px-4 text-white">
          <h1 className="text-4xl font-black mb-2">Privacy Policy</h1>
          <p className="text-blue-200">Last updated: 1 January 2025</p>
        </div>
      </div>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-2xl border border-slate-100 p-8 prose prose-slate max-w-none">
          {[
            { title: "1. Information We Collect", content: "We collect personal information you provide when making a booking, creating an account, or contacting us. This includes your name, email address, phone number, driving license details, and payment information." },
            { title: "2. How We Use Your Information", content: "We use your information to process bookings, provide customer support, send booking confirmations and receipts, improve our services, and comply with legal obligations." },
            { title: "3. Information Sharing", content: "We do not sell your personal information. We share data only with vehicle suppliers necessary to fulfill your booking, payment processors for secure transactions, and government authorities when legally required." },
            { title: "4. Data Security", content: "We implement industry-standard security measures including SSL encryption, secure payment processing, and regular security audits to protect your personal information." },
            { title: "5. Your Rights", content: "You have the right to access, correct, or delete your personal data. Contact us at privacy@gmcarrental.com to exercise these rights." },
            { title: "6. Cookies", content: "We use cookies to improve your experience on our website. You can control cookie settings through your browser preferences." },
            { title: "7. Contact Us", content: "For privacy-related queries, contact our Data Protection Officer at privacy@gmcarrental.com or call +60 12-345 6789." },
          ].map(({ title, content }) => (
            <div key={title} className="mb-8">
              <h2 className="text-xl font-bold text-slate-900 mb-3">{title}</h2>
              <p className="text-slate-600 leading-relaxed">{content}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

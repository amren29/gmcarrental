import Link from "next/link";
import { Car, Phone, Mail, MapPin, Share2, AtSign, MessageCircle, PlayCircle } from "lucide-react";

const LINKS = {
  company: [
    { label: "About Us", href: "/about" },
    { label: "Contact", href: "/contact" },
    { label: "Careers", href: "#" },
    { label: "Press", href: "#" },
  ],
  services: [
    { label: "Browse Vehicles", href: "/vehicles" },
    { label: "Long-Term Rental", href: "/vehicles?type=monthly" },
    { label: "Corporate Rental", href: "#" },
    { label: "Airport Transfer", href: "#" },
  ],
  support: [
    { label: "FAQ", href: "/faq" },
    { label: "Privacy Policy", href: "/privacy" },
    { label: "Terms & Conditions", href: "/terms" },
    { label: "Refund Policy", href: "#" },
  ],
};

export function Footer() {
  return (
    <footer className="bg-slate-900 text-slate-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 mb-12">
          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href="/" className="inline-block mb-4">
              <p className="font-black text-white text-lg tracking-tight">GM<span className="text-blue-400"> Car Rental</span></p>
              <p className="text-xs text-slate-400 mt-0.5">Premium Car Hire Malaysia</p>
            </Link>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm mb-6">
              Malaysia&apos;s trusted car rental platform. Premium vehicles, transparent pricing, and exceptional service for every journey.
            </p>
            <div className="flex flex-col gap-2.5">
              <a href="tel:+60123456789" className="flex items-center gap-2.5 text-sm hover:text-white transition-colors">
                <Phone size={14} className="text-blue-400" />
                +60 12-345 6789
              </a>
              <a href="mailto:hello@gmcarrental.com" className="flex items-center gap-2.5 text-sm hover:text-white transition-colors">
                <Mail size={14} className="text-blue-400" />
                hello@gmcarrental.com
              </a>
              <div className="flex items-start gap-2.5 text-sm">
                <MapPin size={14} className="text-blue-400 mt-0.5 flex-shrink-0" />
                Level 12, Menara Airmas, Jalan P. Ramlee, 50250 Kuala Lumpur
              </div>
            </div>
            <div className="flex items-center gap-3 mt-6">
              {[
                { icon: Share2, href: "#", label: "Facebook" },
                { icon: AtSign, href: "#", label: "Instagram" },
                { icon: MessageCircle, href: "#", label: "Twitter" },
                { icon: PlayCircle, href: "#", label: "YouTube" },
              ].map(({ icon: Icon, href, label }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  className="w-9 h-9 bg-slate-800 hover:bg-blue-600 rounded-xl flex items-center justify-center transition-colors"
                >
                  <Icon size={16} />
                </a>
              ))}
            </div>
          </div>

          {/* Links */}
          {(Object.entries(LINKS) as [keyof typeof LINKS, typeof LINKS.company][]).map(([key, links]) => (
            <div key={key}>
              <h4 className="font-semibold text-white mb-4 capitalize">{key}</h4>
              <ul className="flex flex-col gap-2.5">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm hover:text-white transition-colors">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom */}
        <div className="pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-sm text-slate-500">
            &copy; {new Date().getFullYear()} GM Car Rental Sdn. Bhd. All rights reserved.
          </p>
          <div className="flex items-center gap-4">
            <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/PayPal.svg/120px-PayPal.svg.png" alt="PayPal" className="h-5 opacity-40 hover:opacity-70 transition-opacity" />
            <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/2/2a/Mastercard-logo.svg/72px-Mastercard-logo.svg.png" alt="Mastercard" className="h-6 opacity-40 hover:opacity-70 transition-opacity" />
            <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/5/5e/Visa_Inc._logo.svg/100px-Visa_Inc._logo.svg.png" alt="Visa" className="h-4 opacity-40 hover:opacity-70 transition-opacity" />
            <div className="h-6 px-2 bg-slate-700 rounded-md flex items-center">
              <span className="text-xs font-bold text-slate-300">FPX</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

import { Shield, Award, Clock } from "lucide-react";
import { Link } from "wouter";

// Declare gtag and gtag_report_conversion for TypeScript
declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    gtag_report_conversion?: (url?: string) => boolean;
  }
}

export default function Footer() {
  const currentYear = new Date().getFullYear();
  
  const handleFooterPhoneClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (window.gtag) {
      window.gtag('event', 'phone_call_click', { event_category: 'Contact', event_label: 'Phone Number Click' });
    }
    if (window.gtag_report_conversion) {
      window.gtag_report_conversion('tel:0272166882');
    } else {
      window.location.href = 'tel:0272166882';
    }
  };
  
  const handleFooterEmailClick = () => {
    if (window.gtag) {
      window.gtag('event', 'click', {
        'event_category': 'Lead Generation',
        'event_label': 'Email Click - Footer',
        'value': 1
      });
    }
  };

  return (
    <footer className="bg-black border-t border-gray-800 py-6">
      <div className="max-w-6xl mx-auto px-6">
        <div className="grid lg:grid-cols-4 gap-8">
          {/* Company Info */}
          <div className="lg:col-span-2">
            <p className="text-gray-300 mb-6 leading-relaxed">
              Qualified arborists and tree surgeons in Gisborne. Tree services for removal, pruning, stump grinding, hedge trimming and mulch.
            </p>
            
            {/* Key Features */}
            <div className="flex flex-wrap gap-6">
              <div className="flex items-center text-sm">
                <Shield className="h-4 w-4 mr-2 text-primary" />
                <span className="text-gray-300">Insured</span>
              </div>
              <div className="flex items-center text-sm">
                <Award className="h-4 w-4 mr-2 text-primary" />
                <span className="text-gray-300">Qualified Arborists</span>
              </div>
              <div className="flex items-center text-sm">
                <Clock className="h-4 w-4 mr-2 text-primary" />
                <span className="text-gray-300">24/7 Emergency</span>
              </div>
            </div>
          </div>

          {/* Services */}
          <div>
            <h3 className="font-semibold text-white mb-4">Services</h3>
            <ul className="space-y-2">
              <li>
                <Link href="/tree-removal" className="text-gray-300 hover:text-orange-400 transition-colors" data-testid="link-footer-tree-removal">
                  Tree removal Gisborne
                </Link>
              </li>
              <li>
                <Link href="/tree-pruning" className="text-gray-300 hover:text-orange-400 transition-colors" data-testid="link-footer-tree-pruning">
                  Tree Pruning
                </Link>
              </li>
              <li>
                <Link href="/stump-grinding" className="text-gray-300 hover:text-orange-400 transition-colors" data-testid="link-footer-stump-grinding">
                  Stump Grinding
                </Link>
              </li>
              <li>
                <Link href="/hedge-trimming" className="text-gray-300 hover:text-orange-400 transition-colors" data-testid="link-footer-hedge-trimming">
                  Hedge Trimming
                </Link>
              </li>
              <li>
                <Link href="/emergency-tree-removal" className="text-gray-300 hover:text-orange-400 transition-colors">
                  Emergency Tree Removal
                </Link>
              </li>
              <li>
                <Link href="/mulch" className="text-gray-300 hover:text-orange-400 transition-colors">
                  Arborist mulch
                </Link>
              </li>
              <li>
                <Link href="/wairoa" className="text-gray-300 hover:text-orange-400 transition-colors">
                  Arborist Wairoa
                </Link>
              </li>
              <li>
                <Link href="/east-coast" className="text-gray-300 hover:text-orange-400 transition-colors">
                  East Coast Arborist
                </Link>
              </li>
              <li>
                <Link href="/blog" className="text-gray-300 hover:text-orange-400 transition-colors" data-testid="link-footer-blog">
                  Tree Care Blog
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="font-semibold text-white mb-4">Contact</h3>
            <div className="space-y-2">
              <a 
                href="mailto:quotes@treemarkables.nz" 
                onClick={handleFooterEmailClick}
                className="text-gray-300 text-sm hover:text-orange-400 transition-colors cursor-pointer" 
                data-testid="link-footer-email"
              >
                quotes@treemarkables.nz
              </a>
              <a 
                href="tel:0272166882" 
                onClick={handleFooterPhoneClick}
                className="text-gray-300 text-sm hover:text-orange-400 transition-colors cursor-pointer" 
                data-testid="link-footer-phone"
              >
                027-216-6882
              </a>
              <p className="text-gray-300 text-sm" data-testid="text-footer-location">
                260 Cochrane Street, Elgin, Gisborne 4010
              </p>
              <p className="text-gray-300 text-sm">
                6:00am to 6:00pm, seven days. Emergency tree removal is 24/7.
              </p>
              <p className="text-gray-300 text-sm">
                Gisborne, Tairāwhiti, Wairoa &amp; the East Coast
              </p>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-700 mt-8 pt-8 text-center space-y-2">
          <p className="text-gray-400 text-sm" data-testid="text-copyright">
            © {currentYear} Treemarkables. All rights reserved. Professional tree removal services.
          </p>
          <Link href="/privacy-policy" className="text-gray-400 text-sm hover:text-orange-400 transition-colors" data-testid="link-footer-privacy">
            Privacy Policy
          </Link>
        </div>
      </div>
    </footer>
  );
}
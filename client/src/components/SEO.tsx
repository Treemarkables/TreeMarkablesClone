import { useEffect } from 'react';
import { marketingRobotsContent } from '@shared/treemarkablesMarketingPaths';
import { TREEMARKABLES_YARD_LATITUDE, TREEMARKABLES_YARD_LONGITUDE } from '@shared/treemarkablesYard';

const YARD_GEO = `${TREEMARKABLES_YARD_LATITUDE}, ${TREEMARKABLES_YARD_LONGITUDE}`;

interface SEOProps {
  title: string;
  description: string;
  keywords?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  canonicalUrl?: string;
  structuredData?: object;
  /** Overrides the host default. Use noindex for pages that must not be indexed. */
  robots?: string;
}

export default function SEO({ 
  title, 
  description, 
  keywords, 
  ogTitle, 
  ogDescription, 
  ogImage,
  canonicalUrl,
  structuredData,
  robots,
}: SEOProps) {
  useEffect(() => {
    // Update document title
    document.title = title;

    // Update or create meta tags
    const updateMetaTag = (name: string, content: string, property = false) => {
      const attribute = property ? 'property' : 'name';
      let tag = document.querySelector(`meta[${attribute}="${name}"]`);
      
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attribute, name);
        document.head.appendChild(tag);
      }
      
      tag.setAttribute('content', content);
    };

    // Update basic meta tags
    updateMetaTag('description', description);
    if (keywords) updateMetaTag('keywords', keywords);

    // Add canonical URL
    if (canonicalUrl) {
      let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.rel = 'canonical';
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.href = canonicalUrl;
    }

    // Update Open Graph tags
    updateMetaTag('og:title', ogTitle || title, true);
    updateMetaTag('og:description', ogDescription || description, true);
    updateMetaTag('og:type', 'website', true);
    updateMetaTag('og:site_name', 'Treemarkables', true);
    updateMetaTag('og:url', canonicalUrl || window.location.href, true);
    
    if (ogImage) {
      updateMetaTag('og:image', ogImage, true);
      updateMetaTag('og:image:width', '1200', true);
      updateMetaTag('og:image:height', '630', true);
      updateMetaTag('og:image:alt', ogTitle || title, true);
    }

    // Twitter Card tags
    updateMetaTag('twitter:card', 'summary_large_image');
    updateMetaTag('twitter:title', ogTitle || title);
    updateMetaTag('twitter:description', ogDescription || description);
    
    if (ogImage) {
      updateMetaTag('twitter:image', ogImage);
    }

    // Local business tags
    updateMetaTag('geo.region', 'NZ-GIS');
    updateMetaTag('geo.placename', 'Gisborne');
    updateMetaTag('geo.position', YARD_GEO);
    updateMetaTag('ICBM', YARD_GEO);

    // Add viewport meta tag
    let viewportTag = document.querySelector('meta[name="viewport"]');
    if (!viewportTag) {
      viewportTag = document.createElement('meta');
      viewportTag.setAttribute('name', 'viewport');
      viewportTag.setAttribute('content', 'width=device-width, initial-scale=1.0');
      document.head.appendChild(viewportTag);
    }

    // www marketing pages are indexable. The same components also render for a
    // logged-out browser on app.treemarkables.co.nz `/` (the app entry, which
    // must not 301). That host stays noindex, nofollow so it cannot outrank www.
    updateMetaTag('robots', robots || marketingRobotsContent(window.location.hostname));

    // Add author meta tag
    updateMetaTag('author', 'Treemarkables');

    // Add structured data
    if (structuredData) {
      let script = document.querySelector('#structured-data') as HTMLScriptElement;
      if (!script) {
        script = document.createElement('script');
        script.id = 'structured-data';
        script.type = 'application/ld+json';
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(structuredData);
    }

  }, [title, description, keywords, ogTitle, ogDescription, ogImage, canonicalUrl, structuredData, robots]);

  return null;
}
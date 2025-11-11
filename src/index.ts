import axios from 'axios';
import * as cheerio from 'cheerio';
import { URL } from 'url';

export interface CrawlOptions {
  maxPages?: number;
  maxChars?: number;
  timeout?: number;
  delay?: number;
}

export interface PageData {
  url: string;
  title: string;
  metaDescription?: string;
  headings: string[];
  content: string;
  wordCount: number;
  charCount: number;
  images: ImageData[];
  links: string[];
}

export interface ImageData {
  src: string;
  alt?: string;
  title?: string;
  width: number;
  height: number;
  className?: string;
  category: string;
}

export interface CrawlResult {
  success: boolean;
  data?: {
    formattedContent: string;
    statistics: {
      pagesScraped: number;
      totalCharacters: number;
      totalWords: number;
      totalLinksDiscovered: number;
      iterations: number;
    };
    pages: PageData[];
  };
  error?: string;
}

export class WebCrawler {
  private visited = new Set<string>();
  private discovered = new Set<string>();
  private scrapedData: PageData[] = [];
  private totalChars = 0;
  private pageCount = 0;
  private iterationCount = 0;

  async crawl(baseUrl: string, options: CrawlOptions = {}): Promise<CrawlResult> {
    const planLimits = {
      pages: options.maxPages || 50,
      maxChars: options.maxChars || 500000,
      timeout: options.timeout || 15000,
      delay: options.delay || 1000
    };

    try {
      // Reset state
      this.visited.clear();
      this.discovered.clear();
      this.scrapedData = [];
      this.totalChars = 0;
      this.pageCount = 0;
      this.iterationCount = 0;

      const baseDomain = new URL(baseUrl).hostname;
      const rootDomain = baseDomain.replace('www.', '');
      
      this.discovered.add(baseUrl);

      // Main iterative loop
      while (true) {
        this.iterationCount++;
        
        const urlsToProcess = Array.from(this.discovered).filter(
          url => !this.visited.has(url)
        );

        if (urlsToProcess.length === 0) break;
        if (this.pageCount >= planLimits.pages || this.totalChars >= planLimits.maxChars) break;

        const newLinksThisIteration = new Set<string>();

        for (const url of urlsToProcess) {
          if (this.pageCount >= planLimits.pages || this.totalChars >= planLimits.maxChars) break;
          if (this.visited.has(url)) continue;

          const { success, newLinks } = await this.scrapeUrlAndExtractLinks(
            url, 
            rootDomain, 
            planLimits
          );

          if (success) {
            this.pageCount++;
            newLinks.forEach(link => {
              if (!this.discovered.has(link)) {
                this.discovered.add(link);
                newLinksThisIteration.add(link);
              }
            });
          }

          await new Promise(resolve => setTimeout(resolve, planLimits.delay));
        }

        if (newLinksThisIteration.size === 0) break;
      }

      // Format results
      const formattedContent = this.formatScrapedData();
      
      return {
        success: true,
        data: {
          formattedContent,
          statistics: {
            pagesScraped: this.scrapedData.length,
            totalCharacters: this.totalChars,
            totalWords: this.scrapedData.reduce((sum, page) => sum + page.wordCount, 0),
            totalLinksDiscovered: this.discovered.size,
            iterations: this.iterationCount
          },
          pages: this.scrapedData
        }
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  private async scrapeUrlAndExtractLinks(
    url: string, 
    rootDomain: string,
    planLimits: CrawlOptions
  ): Promise<{ success: boolean; newLinks: string[] }> {
    if (this.visited.has(url)) return { success: false, newLinks: [] };
    
    this.visited.add(url);

    try {
      // Skip binary files
      const urlPath = new URL(url).pathname.toLowerCase();
      if (urlPath.match(/\.(pdf|jpg|jpeg|png|gif|bmp|svg|webp|ico)$/i)) {
        return { success: false, newLinks: [] };
      }

      const response = await axios.get(url, {
        timeout: planLimits.timeout || 15000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ByteVision-Bot/1.0)'
        },
        maxRedirects: 3
      });

      const $ = cheerio.load(response.data);

      // Remove non-content elements
      $('script, style, nav, header, footer, .menu, .navigation, .sidebar, .ads').remove();

      // Extract content
      const title = $('title').text().trim() || 'Geen titel';
      const metaDescription = $('meta[name="description"]').attr('content');
      const headings: string[] = [];
      
      $('h1, h2, h3, h4').each((i, el) => {
        const text = $(el).text().trim();
        if (text && text.length > 0 && text.length < 100) {
          headings.push(text);
        }
      });

      let allText = $('body').text().trim();
      allText = allText.replace(/\s+/g, ' ').replace(/\n+/g, '\n').trim();

      // Extract images
      const images: ImageData[] = [];
      $('img[src]').each((i, elem) => {
        const $img = $(elem);
        const src = $img.attr('src') || $img.attr('data-src') || $img.attr('data-original');
        
        if (src && !src.startsWith('data:')) {
          try {
            const fullSrc = new URL(src, url).toString();
            images.push({
              src: fullSrc,
              alt: $img.attr('alt'),
              title: $img.attr('title'),
              width: parseInt($img.attr('width') || '0'),
              height: parseInt($img.attr('height') || '0'),
              className: $img.attr('class'),
              category: 'general'
            });
          } catch (e) {
            // Skip invalid URLs
          }
        }
      });

      // Extract links
      const newLinks: string[] = [];
      $('a[href]').each((i, el) => {
        const href = $(el).attr('href');
        if (href && !href.startsWith('#') && !href.startsWith('mailto:') && !href.startsWith('tel:')) {
          try {
            const fullUrl = new URL(href, url).toString();
            const linkDomain = new URL(fullUrl).hostname;
            const linkRootDomain = linkDomain.replace('www.', '');

            const isSameDomain = linkRootDomain === rootDomain;
            const isSubdomain = linkRootDomain.endsWith('.' + rootDomain);

            if (isSameDomain || isSubdomain) {
              newLinks.push(fullUrl);
            }
          } catch (e) {
            // Invalid URL, skip
          }
        }
      });

      // Prepare page data
      const pageData: PageData = {
        url,
        title,
        metaDescription,
        headings: headings.slice(0, 10),
        content: allText,
        wordCount: allText.split(/\s+/).length,
        charCount: allText.length,
        images,
        links: [...new Set(newLinks)]
      };

      // Check character limit
      if (this.totalChars + pageData.charCount > (planLimits.maxChars || 500000)) {
        const remainingChars = (planLimits.maxChars || 500000) - this.totalChars;
        if (remainingChars > 0) {
          pageData.content = pageData.content.substring(0, remainingChars);
          pageData.charCount = remainingChars;
          this.totalChars = planLimits.maxChars || 500000;
        } else {
          return { success: false, newLinks: [] };
        }
      } else {
        this.totalChars += pageData.charCount;
      }

      this.scrapedData.push(pageData);
      
      return { success: true, newLinks };
    } catch (error: any) {
      console.warn(`Failed to scrape ${url}: ${error.message}`);
      return { success: false, newLinks: [] };
    }
  }

  private formatScrapedData(): string {
    return this.scrapedData.map(page => {
      let formatted = `${page.title} (${page.url})`;
      if (page.metaDescription) formatted += `\n${page.metaDescription}`;
      if (page.headings.length > 0) formatted += `\nOnderwerpen: ${page.headings.join(', ')}`;
      formatted += `\n${page.content}`;
      return formatted;
    }).join('\n\n---\n\n');
  }
}

// Export convenience function
export async function crawlWebsite(url: string, options?: CrawlOptions): Promise<CrawlResult> {
  const crawler = new WebCrawler();
  return crawler.crawl(url, options);
}

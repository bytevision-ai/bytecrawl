// src/index.ts
import axios from "axios";
import * as cheerio from "cheerio";
import { URL } from "url";
var Semaphore = class {
  constructor(count) {
    this.tasks = [];
    this.count = count;
  }
  schedule() {
    if (this.tasks.length > 0 && this.count > 0) {
      this.count--;
      const next = this.tasks.shift();
      next();
    }
  }
  execute(task) {
    return new Promise((resolve, reject) => {
      const taskWrapper = () => {
        task().then(resolve).catch(reject).finally(() => {
          this.count++;
          this.schedule();
        });
      };
      this.tasks.push(taskWrapper);
      this.schedule();
    });
  }
};
var WebCrawler = class {
  constructor() {
    this.visited = /* @__PURE__ */ new Set();
    this.discovered = /* @__PURE__ */ new Set();
    this.scrapedData = [];
    this.totalChars = 0;
    this.pageCount = 0;
    this.iterationCount = 0;
  }
  async crawl(baseUrl, options = {}) {
    const planLimits = {
      pages: options.maxPages || 50,
      maxChars: options.maxChars || 5e5,
      timeout: options.timeout || 15e3,
      delay: options.delay || 250,
      // Reduced delay for concurrent requests
      concurrency: options.concurrency || 5,
      // Added concurrency
      maxRetries: options.maxRetries || 3
      // Added retries
    };
    try {
      this.visited.clear();
      this.discovered.clear();
      this.scrapedData = [];
      this.totalChars = 0;
      this.pageCount = 0;
      this.iterationCount = 0;
      const baseDomain = new URL(baseUrl).hostname;
      const rootDomain = baseDomain.replace("www.", "");
      this.discovered.add(baseUrl);
      const semaphore = new Semaphore(planLimits.concurrency);
      while (true) {
        this.iterationCount++;
        const urlsToProcess = Array.from(this.discovered).filter(
          (url) => !this.visited.has(url)
        );
        if (urlsToProcess.length === 0) break;
        if (this.pageCount >= planLimits.pages || this.totalChars >= planLimits.maxChars) break;
        const newLinksThisIteration = /* @__PURE__ */ new Set();
        const results = await Promise.allSettled(
          urlsToProcess.map((url) => semaphore.execute(async () => {
            if (this.pageCount >= planLimits.pages || this.totalChars >= planLimits.maxChars || this.visited.has(url)) {
              return { success: false, newLinks: [] };
            }
            return this.scrapeSingleUrl(url, rootDomain, planLimits);
          }))
        );
        results.forEach((result) => {
          if (result.status === "fulfilled" && result.value.success) {
            result.value.newLinks.forEach((link) => {
              if (!this.discovered.has(link)) {
                newLinksThisIteration.add(link);
              }
            });
          }
        });
        newLinksThisIteration.forEach((link) => this.discovered.add(link));
        if (newLinksThisIteration.size === 0) break;
        await new Promise((resolve) => setTimeout(resolve, planLimits.delay));
      }
      const formattedContent = this.formatScrapedData();
      const hasNextPage = Array.from(this.discovered).some((url) => !this.visited.has(url)) && this.pageCount < (options.maxPages || Infinity);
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
          pages: this.scrapedData,
          hasNextPage,
          // Placeholder for token logic
          nextPageToken: hasNextPage ? Buffer.from(JSON.stringify({ discovered: Array.from(this.discovered) })).toString("base64") : void 0
        }
      };
    } catch (error) {
      console.error("An unexpected error occurred during the crawl:", error);
      return {
        success: false,
        error: error.message
      };
    }
  }
  async scrapeSingleUrl(url, rootDomain, planLimits, retries = 0) {
    if (this.visited.has(url)) {
      return { success: false, newLinks: [] };
    }
    this.visited.add(url);
    try {
      const urlPath = new URL(url).pathname.toLowerCase();
      if (urlPath.match(/\.(pdf|jpg|jpeg|png|gif|bmp|svg|webp|ico|zip|rar|mp3|mp4)$/i)) {
        return { success: false, newLinks: [] };
      }
      const response = await axios.get(url, {
        timeout: planLimits.timeout,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ByteVision-Bot/1.0)" },
        maxRedirects: 3
      });
      const $ = cheerio.load(response.data);
      $("script, style, nav, header, footer, .menu, .navigation, .sidebar, .ads, noscript").remove();
      const title = $("title").text().trim() || "No Title";
      let allText = $("body").text().trim().replace(/\s+/g, " ").replace(/\n+/g, "\n");
      if (this.totalChars + allText.length > planLimits.maxChars) {
        const remainingChars = planLimits.maxChars - this.totalChars;
        allText = allText.substring(0, remainingChars > 0 ? remainingChars : 0);
      }
      if (allText.length === 0) return { success: false, newLinks: [] };
      this.pageCount++;
      this.totalChars += allText.length;
      const newLinks = [];
      $("a[href]").each((i, el) => {
        const href = $(el).attr("href");
        if (href && !href.startsWith("#") && !href.startsWith("mailto:") && !href.startsWith("tel:")) {
          try {
            const fullUrl = new URL(href, url).toString().split("#")[0];
            const linkDomain = new URL(fullUrl).hostname;
            if (linkDomain.replace("www.", "") === rootDomain || linkDomain.endsWith(`.${rootDomain}`)) {
              newLinks.push(fullUrl);
            }
          } catch (e) {
          }
        }
      });
      this.scrapedData.push({
        url,
        title,
        content: allText,
        wordCount: allText.split(/\s+/).length,
        charCount: allText.length,
        // Add default/empty values for other fields
        metaDescription: $('meta[name="description"]').attr("content") || "",
        headings: [],
        images: [],
        links: [...new Set(newLinks)]
      });
      return { success: true, newLinks: [...new Set(newLinks)] };
    } catch (error) {
      if ((error.code === "ECONNABORTED" || error.code === "ENOTFOUND" || error.code === "ETIMEDOUT") && retries < planLimits.maxRetries) {
        console.warn(`Retrying ${url} (attempt ${retries + 1}) due to network error: ${error.code}`);
        await new Promise((resolve) => setTimeout(resolve, 2e3 * (retries + 1)));
        this.visited.delete(url);
        return this.scrapeSingleUrl(url, rootDomain, planLimits, retries + 1);
      }
      console.error(`Failed to scrape ${url} after ${retries} retries: ${error.message}`);
      return { success: false, newLinks: [] };
    }
  }
  formatScrapedData() {
    return this.scrapedData.map((page) => {
      let formatted = `URL: ${page.url}
Title: ${page.title}`;
      if (page.metaDescription) formatted += `
Description: ${page.metaDescription}`;
      formatted += `

${page.content}`;
      return formatted;
    }).join("\n\n---\n\n");
  }
};
async function crawlWebsite(url, options) {
  const crawler = new WebCrawler();
  return crawler.crawl(url, options);
}
export {
  WebCrawler,
  crawlWebsite
};

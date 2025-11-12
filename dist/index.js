"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  WebCrawler: () => WebCrawler,
  crawlWebsite: () => crawlWebsite
});
module.exports = __toCommonJS(index_exports);
var import_axios = __toESM(require("axios"));
var cheerio = __toESM(require("cheerio"));
var import_url = require("url");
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
      delay: options.delay || 1e3
    };
    try {
      this.visited.clear();
      this.discovered.clear();
      this.scrapedData = [];
      this.totalChars = 0;
      this.pageCount = 0;
      this.iterationCount = 0;
      const baseDomain = new import_url.URL(baseUrl).hostname;
      const rootDomain = baseDomain.replace("www.", "");
      this.discovered.add(baseUrl);
      while (true) {
        this.iterationCount++;
        const urlsToProcess = Array.from(this.discovered).filter(
          (url) => !this.visited.has(url)
        );
        if (urlsToProcess.length === 0) break;
        if (this.pageCount >= planLimits.pages || this.totalChars >= planLimits.maxChars) break;
        const newLinksThisIteration = /* @__PURE__ */ new Set();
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
            newLinks.forEach((link) => {
              if (!this.discovered.has(link)) {
                this.discovered.add(link);
                newLinksThisIteration.add(link);
              }
            });
          }
          await new Promise((resolve) => setTimeout(resolve, planLimits.delay));
        }
        if (newLinksThisIteration.size === 0) break;
      }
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
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
  async scrapeUrlAndExtractLinks(url, rootDomain, planLimits) {
    if (this.visited.has(url)) return { success: false, newLinks: [] };
    this.visited.add(url);
    try {
      const urlPath = new import_url.URL(url).pathname.toLowerCase();
      if (urlPath.match(/\.(pdf|jpg|jpeg|png|gif|bmp|svg|webp|ico)$/i)) {
        return { success: false, newLinks: [] };
      }
      const response = await import_axios.default.get(url, {
        timeout: planLimits.timeout || 15e3,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ByteVision-Bot/1.0)"
        },
        maxRedirects: 3
      });
      const $ = cheerio.load(response.data);
      $("script, style, nav, header, footer, .menu, .navigation, .sidebar, .ads").remove();
      const title = $("title").text().trim() || "Geen titel";
      const metaDescription = $('meta[name="description"]').attr("content");
      const headings = [];
      $("h1, h2, h3, h4").each((i, el) => {
        const text = $(el).text().trim();
        if (text && text.length > 0 && text.length < 100) {
          headings.push(text);
        }
      });
      let allText = $("body").text().trim();
      allText = allText.replace(/\s+/g, " ").replace(/\n+/g, "\n").trim();
      const images = [];
      $("img[src]").each((i, elem) => {
        const $img = $(elem);
        const src = $img.attr("src") || $img.attr("data-src") || $img.attr("data-original");
        if (src && !src.startsWith("data:")) {
          try {
            const fullSrc = new import_url.URL(src, url).toString();
            images.push({
              src: fullSrc,
              alt: $img.attr("alt"),
              title: $img.attr("title"),
              width: parseInt($img.attr("width") || "0"),
              height: parseInt($img.attr("height") || "0"),
              className: $img.attr("class"),
              category: "general"
            });
          } catch (e) {
          }
        }
      });
      const newLinks = [];
      $("a[href]").each((i, el) => {
        const href = $(el).attr("href");
        if (href && !href.startsWith("#") && !href.startsWith("mailto:") && !href.startsWith("tel:")) {
          try {
            const fullUrl = new import_url.URL(href, url).toString();
            const linkDomain = new import_url.URL(fullUrl).hostname;
            const linkRootDomain = linkDomain.replace("www.", "");
            const isSameDomain = linkRootDomain === rootDomain;
            const isSubdomain = linkRootDomain.endsWith("." + rootDomain);
            if (isSameDomain || isSubdomain) {
              newLinks.push(fullUrl);
            }
          } catch (e) {
          }
        }
      });
      const pageData = {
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
      if (this.totalChars + pageData.charCount > (planLimits.maxChars || 5e5)) {
        const remainingChars = (planLimits.maxChars || 5e5) - this.totalChars;
        if (remainingChars > 0) {
          pageData.content = pageData.content.substring(0, remainingChars);
          pageData.charCount = remainingChars;
          this.totalChars = planLimits.maxChars || 5e5;
        } else {
          return { success: false, newLinks: [] };
        }
      } else {
        this.totalChars += pageData.charCount;
      }
      this.scrapedData.push(pageData);
      return { success: true, newLinks };
    } catch (error) {
      console.warn(`Failed to scrape ${url}: ${error.message}`);
      return { success: false, newLinks: [] };
    }
  }
  formatScrapedData() {
    return this.scrapedData.map((page) => {
      let formatted = `${page.title} (${page.url})`;
      if (page.metaDescription) formatted += `
${page.metaDescription}`;
      if (page.headings.length > 0) formatted += `
Onderwerpen: ${page.headings.join(", ")}`;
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
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  WebCrawler,
  crawlWebsite
});

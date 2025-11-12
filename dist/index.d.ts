interface CrawlOptions {
    maxPages?: number;
    maxChars?: number;
    timeout?: number;
    delay?: number;
    concurrency?: number;
    maxRetries?: number;
}
interface PageData {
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
interface ImageData {
    src: string;
    alt?: string;
    title?: string;
    width: number;
    height: number;
    className?: string;
    category: string;
}
interface CrawlResult {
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
        hasNextPage?: boolean;
        nextPageToken?: string;
    };
    error?: string;
}
declare class WebCrawler {
    private visited;
    private discovered;
    private scrapedData;
    private totalChars;
    private pageCount;
    private iterationCount;
    crawl(baseUrl: string, options?: CrawlOptions): Promise<CrawlResult>;
    private scrapeSingleUrl;
    private formatScrapedData;
}
declare function crawlWebsite(url: string, options?: CrawlOptions): Promise<CrawlResult>;

export { type CrawlOptions, type CrawlResult, type ImageData, type PageData, WebCrawler, crawlWebsite };

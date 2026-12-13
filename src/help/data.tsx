/**
 * What every screen of the help centre reads: the desk's switches and words,
 * its topics, products, categories and articles. Read once when the page
 * opens; a screen asks the port itself for anything a reader's own (their
 * requests, a search).
 */
import { createContext, useContext } from "react";

import type { Article, Category, DeskSettings, Incident, LegalTexts, Product, Topic } from "./port.ts";

export interface HelpData {
  settings: DeskSettings;
  topics: Topic[];
  products: Product[];
  categories: Category[];
  articles: Article[];
  /** Live incidents, for the banner; empty while status is off or none is open. */
  incidents: Incident[];
  /** The install's legal texts (the band, the legal pages, the privacy lines' link). */
  legal: LegalTexts;
}

export const HelpDataContext = createContext<HelpData | null>(null);

export function useHelpData(): HelpData {
  const v = useContext(HelpDataContext);
  if (v === null) throw new Error("useHelpData outside the help centre");
  return v;
}

/** The articles of one category, in the desk's order. */
export const articlesIn = (data: HelpData, categoryId: string): Article[] => data.articles.filter((a) => a.categoryId === categoryId);

export const categoryOf = (data: HelpData, article: Article | undefined): Category | undefined =>
  article === undefined ? undefined : data.categories.find((c) => c.id === article.categoryId);

/** The category an article opens under, for its address. */
export const articleRoute = (data: HelpData, articleId: string, slug: string | null): { view: "article"; slug: string; category: string | null } => {
  const article = data.articles.find((a) => a.id === articleId);
  return { view: "article", slug: article?.slug ?? slug ?? articleId, category: categoryOf(data, article)?.slug ?? null };
};

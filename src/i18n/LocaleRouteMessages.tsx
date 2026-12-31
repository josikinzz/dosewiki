"use client";

import dynamic from "next/dynamic";
import { useSelectedLayoutSegments } from "next/navigation";
import type { ComponentType, ReactNode } from "react";
import { RouteMessagesProvider } from "./client";
import { routeMessagePack, type ClientMessageLocale, type RouteMessagePack } from "./routeMessagePacks";

type PackProvider = ComponentType<{ children: ReactNode }>;

function packProvider(messages: Readonly<Record<string, string>>): { default: PackProvider } {
  return {
    default: function RoutePackProvider({ children }) {
      return <RouteMessagesProvider messages={messages}>{children}</RouteMessagesProvider>;
    },
  };
}

const ROUTE_PACK_PROVIDERS: Readonly<Record<ClientMessageLocale, Readonly<Record<RouteMessagePack, PackProvider>>>> = {
  "zh-Hans": {
    home: dynamic(() => import("./packs/zh-Hans.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/zh-Hans.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/zh-Hans.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/zh-Hans.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/zh-Hans.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/zh-Hans.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/zh-Hans.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/zh-Hans.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/zh-Hans.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  ru: {
    home: dynamic(() => import("./packs/ru.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/ru.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/ru.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/ru.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/ru.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/ru.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/ru.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/ru.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/ru.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  fa: {
    home: dynamic(() => import("./packs/fa.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/fa.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/fa.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/fa.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/fa.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/fa.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/fa.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/fa.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/fa.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  ar: {
    home: dynamic(() => import("./packs/ar.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/ar.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/ar.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/ar.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/ar.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/ar.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/ar.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/ar.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/ar.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  cs: {
    home: dynamic(() => import("./packs/cs.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/cs.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/cs.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/cs.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/cs.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/cs.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/cs.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/cs.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/cs.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  de: {
    home: dynamic(() => import("./packs/de.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/de.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/de.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/de.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/de.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/de.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/de.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/de.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/de.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  es: {
    home: dynamic(() => import("./packs/es.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/es.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/es.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/es.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/es.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/es.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/es.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/es.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/es.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  fr: {
    home: dynamic(() => import("./packs/fr.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/fr.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/fr.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/fr.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/fr.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/fr.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/fr.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/fr.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/fr.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  hi: {
    home: dynamic(() => import("./packs/hi.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/hi.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/hi.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/hi.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/hi.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/hi.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/hi.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/hi.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/hi.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  ja: {
    home: dynamic(() => import("./packs/ja.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/ja.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/ja.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/ja.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/ja.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/ja.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/ja.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/ja.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/ja.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  ko: {
    home: dynamic(() => import("./packs/ko.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/ko.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/ko.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/ko.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/ko.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/ko.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/ko.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/ko.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/ko.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  nl: {
    home: dynamic(() => import("./packs/nl.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/nl.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/nl.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/nl.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/nl.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/nl.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/nl.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/nl.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/nl.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  pl: {
    home: dynamic(() => import("./packs/pl.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/pl.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/pl.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/pl.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/pl.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/pl.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/pl.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/pl.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/pl.site.generated.json").then((pack) => packProvider(pack.default))),
  },
  pt: {
    home: dynamic(() => import("./packs/pt.home.generated.json").then((pack) => packProvider(pack.default))),
    article: dynamic(() => import("./packs/pt.article.generated.json").then((pack) => packProvider(pack.default))),
    effects: dynamic(() => import("./packs/pt.effects.generated.json").then((pack) => packProvider(pack.default))),
    indexes: dynamic(() => import("./packs/pt.indexes.generated.json").then((pack) => packProvider(pack.default))),
    replications: dynamic(() => import("./packs/pt.replications.generated.json").then((pack) => packProvider(pack.default))),
    reports: dynamic(() => import("./packs/pt.reports.generated.json").then((pack) => packProvider(pack.default))),
    glossary: dynamic(() => import("./packs/pt.glossary.generated.json").then((pack) => packProvider(pack.default))),
    docs: dynamic(() => import("./packs/pt.docs.generated.json").then((pack) => packProvider(pack.default))),
    site: dynamic(() => import("./packs/pt.site.generated.json").then((pack) => packProvider(pack.default))),
  },
};

export function LocaleRouteMessages({ locale, children }: { locale: ClientMessageLocale; children: ReactNode }) {
  const Provider = ROUTE_PACK_PROVIDERS[locale][routeMessagePack(useSelectedLayoutSegments())];
  return <Provider>{children}</Provider>;
}

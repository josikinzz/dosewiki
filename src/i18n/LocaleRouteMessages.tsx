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
};

export function LocaleRouteMessages({ locale, children }: { locale: ClientMessageLocale; children: ReactNode }) {
  const Provider = ROUTE_PACK_PROVIDERS[locale][routeMessagePack(useSelectedLayoutSegments())];
  return <Provider>{children}</Provider>;
}

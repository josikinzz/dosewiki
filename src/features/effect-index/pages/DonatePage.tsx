import { AppImage } from "@/components/common/AppImage";
import { PageHeader } from "@/components/layout/PageHeader";
import { PublicMetadataList } from "@/components/layout/PublicContentPrimitives";
import {
  PublicContentShell,
  PublicSectionHeading,
} from "@/components/layout/PublicPagePrimitives";
import { PublicMarkdownBody } from "@/components/pages/PublicMarkdownBody";
import { ContentCard, InteractiveSurface } from "@/components/ui/surface";
import { Icon } from "@/components/common/Icon";
import { proseLinkClassName } from "@/components/common/ProseLink";
import { CopyValueButton } from "./CopyValueButton.client";
import { icons } from "@/utils/iconNames";

const ETHEREUM_ADDRESS = "0xaaAcEF54d563CE7d3Cff5bE5cBeEcAbAf5816f78";
const ETHEREUM_EXPLORER_URL = `https://etherscan.io/address/${ETHEREUM_ADDRESS}`;

const PAYPAL_ADDRESS = "contact@dose.wiki";

const INTRO_MARKDOWN = `If you would be interested in contributing to the Effect Index project we have a number of donation options available. The funds will be used for hosting costs and enable us to devote more of our time to Subjective Effect Documentation.

Any contribution is greatly appreciated!`;

function OutLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={proseLinkClassName}>
      {children}
      <Icon icon={icons.externalLink} size={14} className="ms-1 inline-block align-[-0.1em] opacity-60" />
    </a>
  );
}

export function DonatePage({ intro }: { intro?: string } = {}) {
  return (
    <PublicContentShell width="standard" focusTarget>
      <PageHeader title="Donate" icon={icons.heart} />

      <div className="flex flex-col gap-8 sm:flex-row-reverse sm:items-start sm:gap-10">
        <AppImage
          src="/effectindex/donate.png"
          alt="The Effect Index eye mascot holding up a heart"
          width={784}
          height={1073}
          sizes="(max-width: 640px) 11rem, 14rem"
          className="mx-auto h-auto w-44 shrink-0 sm:mx-0 sm:w-56 [html:not([data-theme=light])_&]:drop-shadow-[0_0_5px_rgb(255_255_255/0.75)]"
        />

        <div className="min-w-0 flex-1">
          <PublicMarkdownBody content={intro || INTRO_MARKDOWN} />
        </div>
      </div>

      <section className="mt-12 space-y-6">
        <PublicSectionHeading icon={icons.heart} title="Options" />

        <PublicMetadataList
          items={[
            {
              key: "patreon",
              icon: icons.star,
              label: "Patreon",
              value: <OutLink href="https://www.patreon.com/JosieKins">Effect Index Patreon</OutLink>,
            },
            {
              key: "teespring",
              icon: icons.shapes,
              label: "Teespring",
              value: <OutLink href="https://teespring.com/stores/effectindex">Merchandise store</OutLink>,
            },
            {
              key: "paypal",
              icon: icons.mail,
              label: "PayPal",
              value: (
                <span className="inline-flex items-center gap-1">
                  {PAYPAL_ADDRESS}
                  <CopyValueButton value={PAYPAL_ADDRESS} label="Copy PayPal address" />
                </span>
              ),
            },
          ]}
        />
      </section>

      <section className="mt-12 space-y-6">
        <PublicSectionHeading icon={icons.hexagon} title="Ethereum" />

        <ContentCard variant="public" padding="lg" radius="xl">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
            <InteractiveSurface
              asChild
              variant="quiet"
              padding="xs"
              radius="lg"
              className="shrink-0"
            >
              <a
                href={ETHEREUM_EXPLORER_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <AppImage
                  src="/effectindex/eth-qrcode.png"
                  alt={`QR code for the Effect Index Ethereum address ${ETHEREUM_ADDRESS}`}
                  width={132}
                  height={132}
                  className="h-[164px] w-[164px] bg-white p-4"
                />
              </a>
            </InteractiveSurface>

            <a
              href={ETHEREUM_EXPLORER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`${proseLinkClassName} min-w-0 break-all text-center font-mono text-sm sm:text-left sm:text-base`}
            >
              {ETHEREUM_ADDRESS}
            </a>
            <CopyValueButton value={ETHEREUM_ADDRESS} label="Copy Ethereum address" />
          </div>
        </ContentCard>
      </section>
    </PublicContentShell>
  );
}

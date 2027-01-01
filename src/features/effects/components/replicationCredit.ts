import { formatMessage, msg, type Translate } from '@/i18n/messages';
import type { ReplicationWithUrl } from '@/types/replications';

const RIGHTS_STATUS_LABELS: Record<string, string> = {
  'creator-retained': msg('Rights remain with the creator or rightsholder.'),
  'explicit-license': msg('Reuse follows the item-specific licence.'),
  unknown: msg('Reuse terms are unknown; contact the creator or rightsholder before reuse.'),
  'permission-granted': msg('Displayed with permission; reuse still depends on the creator or rightsholder.'),
  'public-domain': msg('Marked as public domain.'),
};

const UNATTRIBUTED_CREDIT_MARKERS: Record<string, true> = {
  unknown: true,
  "unknown artist": true,
  anonymous: true,
};

export function hasKnownCreator(artist?: string | null) {
  const marker = artist?.trim().toLowerCase();
  return Boolean(marker && !UNATTRIBUTED_CREDIT_MARKERS[marker]);
}

export function getCreatorByline(
  replication: Pick<ReplicationWithUrl, 'artist'>,
  translate: Translate = formatMessage,
) {
  return hasKnownCreator(replication.artist)
    ? translate(msg('by {{artist}}'), { artist: replication.artist! })
    : translate(msg('Creator unknown'));
}

export function getCaptionCredit(replication: ReplicationWithUrl, translate: Translate = formatMessage) {
  const credit = replication.credit_line?.trim();
  if (credit) {
    return /[.!?]$/.test(credit) ? credit : `${credit}.`;
  }

  return hasKnownCreator(replication.artist)
    ? translate(msg('By {{artist}}.'), { artist: replication.artist! })
    : translate(msg('Creator unknown.'));
}

export function getRightsSummary(
  replication: { license_name?: string | null; rights_status?: string | null },
  translate: Translate = formatMessage,
) {
  if (replication.license_name) {
    return translate(msg('Licence: {{name}}.'), { name: replication.license_name });
  }

  return translate(RIGHTS_STATUS_LABELS[replication.rights_status ?? 'creator-retained']);
}

function hostOf(url?: string | null) {
  if (!url) return null;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

const SITE_NAMES: Record<string, string> = {
  'reddit.com': 'Reddit',
  'redd.it': 'Reddit',
  'imgur.com': 'Imgur',
  'gfycat.com': 'Gfycat',
  'redgifs.com': 'RedGIFs',
  'giphy.com': 'Giphy',
  'streamable.com': 'Streamable',
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'vimeo.com': 'Vimeo',
  'psychonautwiki.org': 'PsychonautWiki',
  'wikipedia.org': 'Wikipedia',
  'wikimedia.org': 'Wikimedia Commons',
  'web.archive.org': 'Internet Archive',
  'pinterest.com': 'Pinterest',
  'pinimg.com': 'Pinterest',
  'deviantart.com': 'DeviantArt',
  'deviantart.net': 'DeviantArt',
  'tumblr.com': 'Tumblr',
  'flickr.com': 'Flickr',
  'staticflickr.com': 'Flickr',
  'instagram.com': 'Instagram',
  'facebook.com': 'Facebook',
  'twitter.com': 'X',
  'x.com': 'X',
  'artstation.com': 'ArtStation',
  'behance.net': 'Behance',
  'patreon.com': 'Patreon',
  'soundcloud.com': 'SoundCloud',
  'bandcamp.com': 'Bandcamp',
  'github.com': 'GitHub',
  'linktr.ee': 'Linktree',
  'bsky.app': 'Bluesky',
  'tiktok.com': 'TikTok',
};

const STORAGE_HOST = /(?:^|\.)(?:r2\.dev|workers\.dev|amazonaws\.com|cloudfront\.net|googleusercontent\.com|storage\.googleapis\.com)$/;

/** A site's name as a reader knows it, or null for file storage. */
export function siteName(url?: string | null): string | null {
  const host = hostOf(url)?.replace(/^www\./, '');
  if (!host || STORAGE_HOST.test(host)) return null;
  const parts = host.split('.');
  for (let index = 0; index < parts.length - 1; index += 1) {
    const name = SITE_NAMES[parts.slice(index).join('.')];
    if (name) return name;
  }
  return host;
}

/** Link labels stored as a bare address read better as the site's name. */
export function linkLabel({ label, url }: { label: string; url: string }): string {
  const plain = (value: string) => value.trim().toLowerCase().replace(/^www\./, '');
  return plain(label) === plain(hostOf(url) ?? '') ? siteName(url) ?? label : label;
}

export function getExternalSourceUrl(replication: ReplicationWithUrl): string | null {
  const source = replication.source_url?.trim();
  if (!source) return null;

  const sourceHost = hostOf(source);
  if (!sourceHost || !siteName(source)) return null;

  if (source === replication.url) return null;
  if (sourceHost === hostOf(replication.url)) return null;
  if (sourceHost === hostOf(replication.thumbnail_url)) return null;

  return source;
}

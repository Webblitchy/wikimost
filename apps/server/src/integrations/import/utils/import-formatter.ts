import { getEmbedUrlAndProvider } from '@docmost/editor-ext';
import { Logger } from '@nestjs/common';
import * as path from 'path';
import { v7 } from 'uuid';
import { InsertableBacklink } from '@docmost/db/types/entity.types';
import { Cheerio, CheerioAPI, load } from 'cheerio';
import slugify from '@sindresorhus/slugify';


const CALLOUT_COLORS: Record<string, string> = {
  blue: 'info',
  green: 'success',
  teal: 'success',
  yellow: 'warning',
  orange: 'warning',
  brown: 'warning',
  red: 'danger',
  pink: 'danger',
  purple: 'note',
};

// Check if text contains Unicode characters (for emojis/icons)
function isUnicodeCharacter(text: string): boolean {
  return text.length > 0 && text.codePointAt(0)! > 127; // Non-ASCII characters
}

export async function formatImportHtml(opts: {
  html: string;
  currentFilePath: string;
  filePathToPageMetaMap: Map<
    string,
    { id: string; title: string; slugId: string }
  >;
  creatorId: string;
  sourcePageId: string;
  workspaceId: string;
  pageDir?: string;
  attachmentCandidates?: string[];
  spaceSlug?: string;
}): Promise<{
  html: string;
  backlinks: InsertableBacklink[];
  pageIcon?: string;
}> {
  const {
    html,
    currentFilePath,
    filePathToPageMetaMap,
    creatorId,
    sourcePageId,
    workspaceId,
  } = opts;
  const $: CheerioAPI = load(html);
  const $root: Cheerio<any> = $.root();

  let pageIcon: string | null = null;
  // extract notion page icon
  const headerIconSpan = $root.find('header .page-header-icon .icon');

  if (headerIconSpan.length > 0) {
    const iconText = (
      headerIconSpan.attr('data-emoji') ?? headerIconSpan.text()
    ).trim();
    if (iconText && isUnicodeCharacter(iconText)) {
      pageIcon = iconText;
    }
  }

  notionFormatter($, $root);
  xwikiFormatter($, $root);
  defaultHtmlFormatter($, $root);

  const backlinks = await rewriteInternalLinksToMentionHtml(
    $,
    $root,
    currentFilePath,
    filePathToPageMetaMap,
    creatorId,
    sourcePageId,
    workspaceId,
    opts.spaceSlug,
  );

  return {
    html: $root.html() || '',
    backlinks,
    pageIcon: pageIcon || undefined,
  };
}

export function xwikiFormatter($: CheerioAPI, $root: Cheerio<any>) {
  const $content = $root.find('#xwikicontent');
  if ($content.length) {
    $root.children().remove();
    $root.append($content.contents());
  }
}

export function defaultHtmlFormatter($: CheerioAPI, $root: Cheerio<any>) {
  $root.find('a[href]').each((_, el) => {
    const $el = $(el);
    const url = $el.attr('href')!;
    const { provider } = getEmbedUrlAndProvider(url);
    if (provider === 'iframe') return;

    const embed = `<div data-type=\"embed\" data-src=\"${url}\" data-provider=\"${provider}\" data-align=\"center\" data-width=\"640\" data-height=\"480\"></div>`;
    $el.replaceWith(embed);
  });

  $root.find('iframe[src]').each((_, el) => {
    const $el = $(el);
    const url = $el.attr('src')!;
    const { provider } = getEmbedUrlAndProvider(url);

    const embed = `<div data-type=\"embed\" data-src=\"${url}\" data-provider=\"${provider}\" data-align=\"center\" data-width=\"640\" data-height=\"480\"></div>`;
    $el.replaceWith(embed);
  });
}

const COLUMN_LAYOUTS = [
  '',
  '',
  'two_equal',
  'three_equal',
  'four_equal',
  'five_equal',
] as const;

export function notionFormatter($: CheerioAPI, $root: Cheerio<any>) {
  // remove page header icon and cover image
  $root.find('.page-header-icon').remove();
  $root.find('.page-cover-image').remove();

  // remove empty description paragraphs
  $root.find('p.page-description').each((_, el) => {
    if (!$(el).text().trim()) $(el).remove();
  });

  // columns
  $root.find('div.column-list').each((_, el) => {
    const $list = $(el);
    const $cols = $list.find('div.column');

    if ($cols.length <= 1) {
      $list.replaceWith($cols.html() || '');
      return;
    }

    const layout = COLUMN_LAYOUTS[$cols.length] ?? 'two_equal';
    let cells = '';
    $cols.each((_, col) => {
      const $col = $(col);
      $col.children('div[style*="display:contents"]').each((_, wrapper) => {
        $(wrapper).replaceWith($(wrapper).html() || '');
      });
      cells += `<div data-type="column">${$col.html()}</div>`;
    });

    $list.replaceWith(
      `<div data-type="columns" data-layout="${layout}">${cells}</div>`,
    );
  });

  // block math → mathBlock
  $root.find('figure.equation[data-notion-equation]').each((_: any, fig: any) => {
    const $fig = $(fig);
    const tex = ($fig.attr('data-notion-equation') ?? '').trim();
    const $math = $('<div>')
      .attr('data-type', 'mathBlock')
      .attr('data-katex', 'true')
      .text(tex);
    $fig.replaceWith($math);
  });

  // inline math → mathInline
  $root.find('span[data-notion-inline-equation]').each((_: any, tok: any) => {
    const $tok = $(tok);

    const $prev = $tok.prev('style');
    if ($prev.length) $prev.remove();

    const tex = ($tok.attr('data-notion-inline-equation') ?? '').trim();

    const $inline = $('<span>')
      .attr('data-type', 'mathInline')
      .attr('data-katex', 'true')
      .text(tex);

    $tok.replaceWith($inline);
  });


  // callouts
  $root
    .find("aside[data-notion-callout]")
    .get()
    .reverse() // for embeded callouts: from deep to shallow
    .forEach((aside) => {
      const $aside = $(aside);

      // Example : <aside><div>emoji</div><div>content</div></aside>
      const $content = $aside.children('div').eq(1);
      if (!$content.length) return;

      const emoji = $aside.attr('data-notion-callout-icon') ?? '';
      const color = ($aside.attr('data-notion-callout-background') ?? '').replace('_background', '');

      const $wrapper = $('<div>')
        .attr('data-type', 'callout')
        .attr('data-callout-type', CALLOUT_COLORS[color] ?? 'default');

      // Check if is an emoji
      if (emoji && (emoji.codePointAt(0) ?? 0) > 127) {
        $wrapper.attr('data-callout-icon', emoji);
      }

      // @ts-ignore
      $content.contents().each((_, child) => $wrapper.append(child));
      $aside.replaceWith($wrapper);
    });


  // to-do lists
  $root
    .find('ul.to-do-list')
    .get()
    .reverse() // From deep to shallow
    .forEach((list) => {
      const $old = $(list);
      const $new = $('<ul>').attr('data-type', 'taskList');

      // Only direct child "li"
      $old.children('li').each((_, li) => {
        const $li = $(li);
        const isChecked = $li.children('.checkbox-on').length > 0;
        const content =
          $li
            .children('span.to-do-children-unchecked, span.to-do-children-checked')
            .html()
            ?.trim() ?? '';

        const $taskItem = $('<li>')
          .attr('data-type', 'taskItem')
          .attr('data-checked', String(isChecked));

        const $input = $('<input>').attr('type', 'checkbox');
        if (isChecked) $input.attr('checked', '');
        const $label = $('<label>').append($input, $('<span>'));

        const $container = $('<div>').append($('<p>').html(content));
        $container.append($li.children('div.indented').contents()); // Add children

        $taskItem.append($label, $container);
        $new.append($taskItem);
      });

      $old.replaceWith($new);
    });

  // Merge following Todo lists into one
  $root.find('ul[data-type="taskList"]').each((_, list) => {
    const $list = $(list);
    let $next = $list.next();
    while ($next.is('ul[data-type="taskList"]')) {
      $list.append($next.children());
      $next.remove();
      $next = $list.next();
    }
  });



  // toggle blocks
  $root
    .find('ul.toggle details')
    .get()
    .reverse()
    .forEach((det) => {
      const $det = $(det);
      const $li = $det.closest('li');
      if ($li.length) {
        $li.before($det);
        if (!$li.children().length) $li.remove();
      }
      const $ul = $det.closest('ul.toggle');
      if ($ul.length) {
        $ul.before($det);
        if (!$ul.children().length) $ul.remove();
      }
    });

  // bookmarks
  $root
    .find('figure')
    .filter((_, fig) => $(fig).find('a.bookmark.source').length > 0)
    .get()
    .reverse()
    .forEach((fig) => {
      const $fig = $(fig);
      const $link = $fig.find('a.bookmark.source').first();
      if (!$link.length) return;

      const href = $link.attr('href')!;
      const title = $link.find('.bookmark-title').text().trim() || href;

      const $newAnchor = $('<a>')
        .addClass('bookmark source')
        .attr('href', href)
        .append($('<div>').addClass('bookmark-info').text(title));

      $fig.replaceWith($newAnchor);
    });

  // underline: Notion uses a bottom border instead of <u>
  $root.find('span[style*="border-bottom"]').each((_, el) => {
    const $el = $(el);
    const style = $el.attr("style") ?? "";

    if (!/border-bottom\s*:\s*0\.05em\s+solid/i.test(style)) {
      // Check if really a underline
      return;
    }

    $el.replaceWith($('<u>').append($el.contents()));
  });

  // replace chars in paragraphs
  $root
    .find('*')
    .addBack()
    .contents()
    .each((_, node) => {

      // 3 = text node
      if (node.nodeType !== 3 || !('data' in node)) {
        return;
      }

      // don't modify code block
      if (node.parent && $(node.parent).closest('pre, code').length) {
        return;
      }
      
      // Remove smart quotes
      node.data = node.data.replaceAll("“", '"');
      node.data = node.data.replaceAll("”", '"');
      node.data = node.data.replaceAll("‘", "'");
      node.data = node.data.replaceAll("’", "'");

      // Remove elipsis
      node.data = node.data.replaceAll("…", "...");
    });

  // remove page link icons
  $root.find('figure.link-to-page img.icon').remove();

  // remove user icons
  $root.find('span.user img.user-icon').remove();

  // remove toc
  $root.find('nav.table_of_contents').remove();
}

export function unwrapFromParagraph($: CheerioAPI, $node: Cheerio<any>) {
  // Keep track of processed wrappers to avoid infinite loops
  const processedWrappers = new Set<any>();

  let $wrapper = $node.closest('p, a');
  while ($wrapper.length) {
    const wrapperElement = $wrapper.get(0);

    // If we've already processed this wrapper, break to avoid infinite loop
    if (processedWrappers.has(wrapperElement)) {
      break;
    }

    processedWrappers.add(wrapperElement);

    // Check if the wrapper contains only whitespace and our target node
    const hasOnlyTargetNode =
      $wrapper.contents().filter((_, el) => {
        const $el = $(el);
        // Skip whitespace-only text nodes. NodeType 3 = text node
        if (el.nodeType === 3 && !$el.text().trim()) {
          return false;
        }
        // Return true if this is not our target node
        return !$el.is($node) && !$node.is($el);
      }).length === 0;

    if (hasOnlyTargetNode) {
      // Replace the wrapper entirely with our node
      $wrapper.replaceWith($node);
    } else {
      // Move the node to before the wrapper, preserving other content
      $wrapper.before($node);
    }

    // look again for any new wrapper around $node
    $wrapper = $node.closest('p, a');
  }
}

export async function rewriteInternalLinksToMentionHtml(
  $: CheerioAPI,
  $root: Cheerio<any>,
  currentFilePath: string,
  filePathToPageMetaMap: Map<
    string,
    { id: string; title: string; slugId: string }
  >,
  creatorId: string,
  sourcePageId: string,
  workspaceId: string,
  spaceSlug?: string,
): Promise<InsertableBacklink[]> {
  const normalize = (p: string) => p.replace(/\\/g, '/');
  const backlinks: InsertableBacklink[] = [];

  $root.find('a[href]').each((_, el) => {
    const $a = $(el);
    const raw = $a.attr('href')!;
    if (raw.startsWith('http') || raw.startsWith('/api/')) return;
    let decodedRaw = raw;
    try {
      decodedRaw = decodeURIComponent(raw);
    } catch (err) {
      Logger.warn(
        `URI malformed in page ${currentFilePath}: ${raw}. Falling back to raw path.`,
        'ImportFormatter',
      );
    }

    let pageMeta: { id: string; title: string; slugId: string } | undefined;

    // Check if the links is a notion page ID
    const notionId = raw.match(/([a-f0-9]{32})(?:\.(?:html|md))?(?:[?#].*)?$/i)?.[1] ?? "";
    if (notionId) {
      pageMeta = filePathToPageMetaMap.get(notionId);
    }
    const resolvedByNotionId = !!pageMeta;

    // Fallback: resolve by path
    if (!pageMeta) {
      const resolvedPath = normalize(
        path.join(path.dirname(currentFilePath), decodedRaw)
      );
      pageMeta = filePathToPageMetaMap.get(resolvedPath);
    }

    if (!pageMeta) {
      if (notionId) {
        Logger.warn(
          `Unresolved Notion link in page ${currentFilePath} (ID ${notionId}): page not found in export.`,
          'ImportFormatter',
        );
      }

      // link to other than a page
      return;
    }

    const linkText = $a.text().trim();
    const titleMatch =
      resolvedByNotionId ||
      linkText === pageMeta.title ||
      linkText === pageMeta.title?.trim();

    const label = linkText || pageMeta.title;
    if (titleMatch) {
      const mentionId = v7();
      const $mention = $('<span>')
        .attr({
          'data-type': 'mention',
          'data-id': mentionId,
          'data-entity-type': 'page',
          'data-entity-id': pageMeta.id,
          'data-label': label,
          'data-slug-id': pageMeta.slugId,
          'data-creator-id': creatorId,
        })
        .text(label);
      $a.replaceWith($mention);
    } else {
      const titleSlug = slugify(pageMeta.title?.substring(0, 70) || 'untitled');
      const pageSlug = `${titleSlug}-${pageMeta.slugId}`;
      const internalHref = spaceSlug
        ? `/s/${spaceSlug}/p/${pageSlug}`
        : `/p/${pageSlug}`;

      $a.attr('href', internalHref);
      $a.attr('data-internal', 'true');
    }

    backlinks.push({ sourcePageId, targetPageId: pageMeta.id, workspaceId });
  });

  return backlinks;
}


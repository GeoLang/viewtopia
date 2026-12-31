import type { ReactNode } from 'react';
import { Anchor, Box } from '@mantine/core';
import Markdown, { type Components } from 'react-markdown';
import { webLink } from '../../lib/webLink';

const DRAWN_ELEMENTS = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'a'];

function OutsideLink({ href, children }: { href?: string; children?: ReactNode }) {
  const address = href && webLink(href);
  if (!address) return children;
  return (
    <Anchor href={address} target="_blank" rel="noopener noreferrer" inherit>
      {children}
    </Anchor>
  );
}

const COMPONENTS: Components = {
  a: ({ href, children }) => <OutsideLink href={href}>{children}</OutsideLink>,
};

export function MarkdownText({ text, label }: { text: string; label?: string }) {
  if (text.trim() === '') return null;
  return (
    <Box fz="xs" className="markdown-text" style={{ overflowWrap: 'anywhere' }}>
      <Markdown skipHtml allowedElements={DRAWN_ELEMENTS} unwrapDisallowed components={COMPONENTS}>
        {label ? `${label} ${text}` : text}
      </Markdown>
    </Box>
  );
}

// A made-up design with the same shape as a builder document.
const para = (text, marks = [{ type: 'fontSize', attrs: { fontSize: 16 } }]) => ({ type: 'paragraph', content: [{ type: 'text', text, marks }] });

export function fixture() {
  const block = (id, type, parent, properties = {}, children) => ({ id, type, uniqueId: `u${id}`, parent, ...(children ? { children } : {}), properties });
  const list = [
    block(100, 'ROOT', null, {}, [101]),
    block(101, 'FREESTYLE_SECTION', 100, {}, [1, 2, 3, 4]),
    block(1, 'TEXT', 101, { text: { type: 'doc', content: [para('Open house is on Friday.')] }, blockPadding: { top: 12, left: 24 } }),
    block(2, 'BUTTON', 101, { text: { type: 'button', content: [{ type: 'text', text: 'Sign up' }] }, href: 'https://example.com/a', color: '#fff', outlookWidth: 120 }),
    block(3, 'SPACER', 101, { height: 20 }),
    block(4, 'IMAGE', 101, { src: 'https://example.com/a.png', alt: 'Banner' }),
  ];
  return Object.fromEntries(list.map((b) => [b.id, b]));
}

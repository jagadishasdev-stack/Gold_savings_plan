import { render } from '@testing-library/react';
import { Markdown } from '@/features/profile/markdown';

describe('Markdown (policy renderer)', () => {
  it('renders headings, lists and bold text', () => {
    const { container } = render(<Markdown source={'## Payments\n\nPaid **only** after verification.\n\n- One\n- Two'} />);
    expect(container.querySelector('h2')?.textContent).toBe('Payments');
    expect(container.querySelector('strong')?.textContent).toBe('only');
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });

  it('never injects raw HTML', () => {
    const { container } = render(<Markdown source={'<img src=x onerror="alert(1)"> <script>alert(1)</script>'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<img');
  });
});

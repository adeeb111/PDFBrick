// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { latexToOmml, ommlElement } from '../src/office/latex-math';
import { mathHtml, keptOmml, storeOmml } from '../src/office/omml';

const shown = (tex: string) => mathHtml(ommlElement(latexToOmml(tex)!)!);
describe('LaTeX into Word equations', () => {
  it('writes the structures Word has', () => {
    const x = latexToOmml('t_{e2e} = \\frac{L}{R} + \\sum_{k=1}^{n} d_k \\le 1\\,\\text{ms}')!;
    for (const tag of ['m:sSub', 'm:f', 'm:num', 'm:den', 'm:nary', 'm:chr m:val="∑"', 'm:nor', '≤']) expect(x).toContain(tag);
    expect(ommlElement(x)).not.toBeNull();
  });
  it('shows as Write shows equations', () => {
    expect(shown('x^2 + y_1')).toBe('<i>x</i><sup>2</sup>+<i>y</i><sub>1</sub>'.replace(/<\/?i>/g, ''));
    expect(shown('\\frac{a+b}{2}')).toContain('/2');
    expect(shown('\\sqrt{x}')).toContain('√');
    expect(shown('\\alpha \\to \\infty')).toBe('α→∞');
  });
  it('matrices, brackets, roots with a degree, accents and functions', () => {
    const m = latexToOmml('\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}')!;
    expect(m.match(/<m:mr>/g)).toHaveLength(2);
    expect(m).toContain('m:begChr m:val="("');
    expect(latexToOmml('\\left[ x \\right]')).toContain('m:endChr m:val="]"');
    expect(latexToOmml('\\sqrt[3]{x}')).toContain('<m:deg><m:r>');
    expect(latexToOmml('\\hat{x}')).toContain('m:acc');
    expect(latexToOmml('\\sin x')).toContain('<m:sty m:val="p"/></m:rPr><m:t xml:space="preserve">sin');
  });
  it('keeps the structure for Word while what is shown is unchanged', () => {
    const x = latexToOmml('\\frac{1}{2}')!, el = document.createElement('span');
    el.innerHTML = shown('\\frac{1}{2}');
    expect(keptOmml(storeOmml(x), el)).toContain('m:f');
  });
  it('leaves what it does not know as typed, and survives broken input', () => {
    expect(latexToOmml('\\unknowncmd x')).toContain('\\unknowncmd');
    expect(() => latexToOmml('\\frac{1}{')).not.toThrow();
    expect(latexToOmml('   ')).toBeNull();
  });
});

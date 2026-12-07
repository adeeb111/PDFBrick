// Web Studio: the editor's own words (its panels, style names, settings), in the language chosen in PDFBrick. GrapesJS
// takes them as its "messages"; each goes through t(), so every language PDFBrick speaks has them all.
import { t } from '../i18n/i18n';

export function editorWords(): Record<string, unknown> {
  const prop = (k: string, w: string) => [k, w] as const;
  const properties = Object.fromEntries([
    prop('float', t('Float')), prop('display', t('Display')), prop('position', t('Position')), prop('top', t('Top')), prop('right', t('Right')),
    prop('left', t('Left')), prop('bottom', t('Bottom')), prop('width', t('Width')), prop('height', t('Height')), prop('max-width', t('Largest width')),
    prop('min-height', t('Smallest height')), prop('margin', t('Space outside')), prop('padding', t('Space inside')), prop('font-family', t('Font')),
    prop('font-size', t('Font size')), prop('font-weight', t('Weight')), prop('letter-spacing', t('Letter spacing')), prop('color', t('Colour')),
    prop('line-height', t('Line height')), prop('text-align', t('Text alignment')), prop('text-shadow', t('Text shadow')), prop('background-color', t('Background colour')),
    prop('border-radius', t('Rounded corners')), prop('border-radius-c', t('Rounded corners')), prop('border', t('Border')), prop('box-shadow', t('Shadow')),
    prop('background', t('Background')), prop('transition', t('Transition')), prop('perspective', t('Perspective')), prop('transform', t('Transform')),
    prop('flex-direction', t('Direction')), prop('flex-wrap', t('Wrap')), prop('justify-content', t('Spread along')), prop('align-items', t('Line up across')),
    prop('align-content', t('Lines up across')), prop('order', t('Order')), prop('flex-basis', t('Start size')), prop('flex-grow', t('Grow')),
    prop('flex-shrink', t('Shrink')), prop('align-self', t('Line up itself')), prop('opacity', t('Opacity')),
    prop('text-shadow-h', 'X'), prop('text-shadow-v', 'Y'), prop('text-shadow-blur', t('Blur')), prop('text-shadow-color', t('Colour')),
    prop('box-shadow-h', 'X'), prop('box-shadow-v', 'Y'), prop('box-shadow-blur', t('Blur')), prop('box-shadow-spread', t('Spread')),
    prop('box-shadow-color', t('Colour')), prop('box-shadow-type', t('Kind')),
    prop('margin-top-sub', t('Top')), prop('margin-right-sub', t('Right')), prop('margin-bottom-sub', t('Bottom')), prop('margin-left-sub', t('Left')),
    prop('padding-top-sub', t('Top')), prop('padding-right-sub', t('Right')), prop('padding-bottom-sub', t('Bottom')), prop('padding-left-sub', t('Left')),
    prop('border-width-sub', t('Width')), prop('border-style-sub', t('Style')), prop('border-color-sub', t('Colour')),
    prop('border-top-left-radius-sub', t('Top left')), prop('border-top-right-radius-sub', t('Top right')), prop('border-bottom-right-radius-sub', t('Bottom right')), prop('border-bottom-left-radius-sub', t('Bottom left')),
    prop('transform-rotate-x', t('Turn X')), prop('transform-rotate-y', t('Turn Y')), prop('transform-rotate-z', t('Turn Z')),
    prop('transform-scale-x', t('Scale X')), prop('transform-scale-y', t('Scale Y')), prop('transform-scale-z', t('Scale Z')),
    prop('transition-property-sub', t('What changes')), prop('transition-duration-sub', t('How long')), prop('transition-timing-function-sub', t('Pace')),
    prop('background-image-sub', t('Picture')), prop('background-repeat-sub', t('Repeat')), prop('background-position-sub', t('Place')),
    prop('background-attachment-sub', t('Scrolls with page')), prop('background-size-sub', t('Size')),
  ]);
  const plain = { placeholder: t('Text') };
  return {
    assetManager: { addButton: t('Add picture'), inputPlh: '', modalTitle: t('Pick a picture'), uploadTitle: t('Drop a picture here, or click to choose one') },
    domComponents: { names: { '': t('Box'), wrapper: t('Page'), text: t('Text'), comment: t('Comment'), image: t('Picture'), video: t('Video'), label: t('Label'), link: t('Link'), map: t('Map'), tfoot: t('Table foot'), tbody: t('Table body'), thead: t('Table head'), table: t('Table'), row: t('Table row'), cell: t('Table cell'), 'pb-keep': t('Kept as it is') } },
    deviceManager: { device: t('Screen'), devices: { desktop: t('Computer'), tablet: t('Tablet'), mobileLandscape: t('Phone'), mobilePortrait: t('Phone') } },
    selectorManager: { label: t('Classes'), selected: t('Selected'), emptyState: t('- State -'), states: { hover: t('Pointer over'), active: t('Pressed'), 'nth-of-type(2n)': t('Every second') } },
    styleManager: {
      empty: t('Pick something on the page to style it.'), layer: t('Layer'), fileButton: t('Pictures'),
      sectors: { general: t('General'), layout: t('Layout'), typography: t('Text'), decorations: t('Look'), extra: t('More'), flex: t('Flex'), dimension: t('Size') },
      properties,
    },
    traitManager: {
      empty: t('Pick something on the page to see its settings.'), label: t('Settings'),
      traits: {
        labels: { id: t('Id'), alt: t('Picture description'), title: t('Tip'), href: t('Link to'), target: t('Opens in'), name: t('Name'), placeholder: t('Hint'), type: t('Kind'), required: t('Needed'), value: t('Value') },
        attributes: { id: plain, alt: plain, title: plain, href: { placeholder: 'https://' } },
        options: { target: { false: t('This window'), _blank: t('New window') } },
      },
    },
    storageManager: { recover: '' },
  };
}

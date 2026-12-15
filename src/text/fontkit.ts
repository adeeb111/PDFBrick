// fontkit with what it needs (its Indic shaper uses regenerator). Large, so it is loaded with the first font that is
// read, never with the first screen: import it with `await import('./fontkit')`.
import 'regenerator-runtime/runtime.js';
import fontkit from '@pdf-lib/fontkit';

export default fontkit;

// In place of the phone's camera (src/phone/camera.ts): there is none here, so pages come from photos.
import { chooseFiles } from '../src/app/dom';
import { PHOTOS } from './files';

export const openCamera = (): Promise<Blob[]> => chooseFiles(PHOTOS, true);

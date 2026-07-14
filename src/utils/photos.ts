import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

export const MAX_PHOTOS_PER_PERSON = 10;
// Long-side cap and JPEG quality chosen to keep each photo's base64 — which,
// stored inline on the person record, gets rewritten to AsyncStorage on
// every single edit anywhere in the tree — in the tens-of-KB range rather
// than multi-megabyte camera originals. Plenty for anything this app
// displays a photo at (a tree node, a globe tooltip, a share card).
const MAX_DIMENSION = 640;
const JPEG_QUALITY = 0.6;

/** Opens the photo library, lets the user pick and (optionally) crop one
 *  image, and returns it resized/compressed to a data URI ready to store
 *  directly in a `Person`'s `photos` array — or null if they canceled.
 *  Throws if photo library permission is denied, so the caller can show
 *  that distinctly from an ordinary cancel. */
export async function pickPersonPhoto(): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Photo library access was denied. Enable it for this app in Settings to add photos.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (result.canceled || result.assets.length === 0) return null;

  const manipulated = await manipulateAsync(result.assets[0].uri, [{ resize: { width: MAX_DIMENSION } }], {
    compress: JPEG_QUALITY,
    format: SaveFormat.JPEG,
    base64: true,
  });
  return manipulated.base64 ? `data:image/jpeg;base64,${manipulated.base64}` : null;
}

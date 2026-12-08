import { Linking } from 'react-native';

import i18n from '@/i18n';

import { inLanguage } from './links';

/** Opens a page of the website, such as the terms or the privacy policy, in the app's language. */
export function openWebsite(url: string) {
  void Linking.openURL(inLanguage(url, i18n.language));
}

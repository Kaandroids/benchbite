import { SymbolView, type SymbolViewProps } from 'expo-symbols';

import { useTheme, type ColorTokens } from '@/theme';

// One entry per icon the app uses: SF Symbols on iOS, Material Symbols on Android and web.
// Outlined variants on both, because Material Symbols render outlined by default.
export const ICONS = {
  account: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  activity: { ios: 'figure.mixed.cardio', android: 'sports_gymnastics', web: 'sports_gymnastics' },
  // Only for an account that signs in with Apple; Material Symbols has no Apple logo.
  apple: { ios: 'apple.logo', android: 'account_circle', web: 'account_circle' },
  archive: { ios: 'archivebox', android: 'inventory_2', web: 'inventory_2' },
  arrow: { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' },
  arrowDown: { ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' },
  arrowUp: { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' },
  average: { ios: 'slash.circle', android: 'block', web: 'block' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  ball: { ios: 'figure.soccer', android: 'sports_soccer', web: 'sports_soccer' },
  barcode: { ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' },
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  bellOff: { ios: 'bell.slash', android: 'notifications_off', web: 'notifications_off' },
  bike: { ios: 'figure.outdoor.cycle', android: 'directions_bike', web: 'directions_bike' },
  bolt: { ios: 'bolt', android: 'bolt', web: 'bolt' },
  bug: { ios: 'ladybug', android: 'bug_report', web: 'bug_report' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  chat: { ios: 'bubble.left', android: 'chat_bubble', web: 'chat_bubble' },
  chart: { ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' },
  code: { ios: 'chevron.left.forwardslash.chevron.right', android: 'code', web: 'code' },
  copy: { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  dance: { ios: 'figure.dance', android: 'nightlife', web: 'nightlife' },
  document: { ios: 'doc.text', android: 'description', web: 'description' },
  down: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  drag: { ios: 'line.3.horizontal', android: 'drag_indicator', web: 'drag_indicator' },
  dumbbell: { ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  error: { ios: 'exclamationmark.circle', android: 'error', web: 'error' },
  eye: { ios: 'eye', android: 'visibility', web: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  expand: {
    ios: 'arrow.up.left.and.arrow.down.right',
    android: 'open_in_full',
    web: 'open_in_full',
  },
  flag: { ios: 'flag', android: 'flag', web: 'flag' },
  flame: { ios: 'flame', android: 'local_fire_department', web: 'local_fire_department' },
  forward: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  gym: { ios: 'building.2', android: 'apartment', web: 'apartment' },
  history: { ios: 'clock.arrow.circlepath', android: 'history', web: 'history' },
  hiking: { ios: 'figure.hiking', android: 'hiking', web: 'hiking' },
  heart: { ios: 'heart', android: 'favorite', web: 'favorite' },
  home: { ios: 'house', android: 'home', web: 'home' },
  image: { ios: 'photo', android: 'image', web: 'image' },
  info: { ios: 'info', android: 'info_i', web: 'info_i' },
  injury: { ios: 'bandage', android: 'healing', web: 'healing' },
  link: { ios: 'link', android: 'link', web: 'link' },
  mail: { ios: 'envelope', android: 'mail', web: 'mail' },
  lock: { ios: 'lock', android: 'lock', web: 'lock' },
  left: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  layers: { ios: 'square.stack.3d.up', android: 'layers', web: 'layers' },
  logOut: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  man: { ios: 'figure.stand', android: 'man', web: 'man' },
  meal: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  mic: { ios: 'mic.fill', android: 'mic', web: 'mic' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  missed: { ios: 'calendar.badge.exclamationmark', android: 'event_busy', web: 'event_busy' },
  moon: { ios: 'moon', android: 'bedtime', web: 'bedtime' },
  notSaid: { ios: 'minus.circle', android: 'do_not_disturb_on', web: 'do_not_disturb_on' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
  notebook: { ios: 'book.closed', android: 'menu_book', web: 'menu_book' },
  offline: { ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' },
  pause: { ios: 'pause.fill', android: 'pause', web: 'pause' },
  person: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' },
  personOff: { ios: 'person.crop.circle.badge.xmark', android: 'person_off', web: 'person_off' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  racket: { ios: 'figure.tennis', android: 'sports_tennis', web: 'sports_tennis' },
  redo: { ios: 'arrow.counterclockwise', android: 'replay', web: 'replay' },
  rowing: { ios: 'figure.rower', android: 'rowing', web: 'rowing' },
  run: { ios: 'figure.run', android: 'directions_run', web: 'directions_run' },
  scale: { ios: 'scalemass', android: 'monitor_weight', web: 'monitor_weight' },
  stairs: { ios: 'figure.stairs', android: 'stairs', web: 'stairs' },
  steps: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' },
  seated: {
    ios: 'figure.seated.seatbelt',
    android: 'airline_seat_recline_normal',
    web: 'airline_seat_recline_normal',
  },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  shield: { ios: 'lock.shield', android: 'shield', web: 'shield' },
  snack: { ios: 'carrot', android: 'nutrition', web: 'nutrition' },
  sparkles: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  speed: { ios: 'speedometer', android: 'speed', web: 'speed' },
  snowflake: { ios: 'snowflake', android: 'ac_unit', web: 'ac_unit' },
  stop: { ios: 'stop.fill', android: 'stop', web: 'stop' },
  standing: { ios: 'figure.stand', android: 'accessibility_new', web: 'accessibility_new' },
  star: { ios: 'star', android: 'star', web: 'star' },
  sun: { ios: 'sun.max', android: 'light_mode', web: 'light_mode' },
  sunrise: { ios: 'sunrise', android: 'wb_twilight', web: 'wb_twilight' },
  swim: { ios: 'figure.pool.swim', android: 'pool', web: 'pool' },
  target: { ios: 'target', android: 'target', web: 'target' },
  timer: { ios: 'timer', android: 'timer', web: 'timer' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  trend: { ios: 'chart.line.uptrend.xyaxis', android: 'show_chart', web: 'show_chart' },
  trophy: { ios: 'trophy', android: 'trophy', web: 'trophy' },
  undo: { ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' },
  up: { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' },
  watch: { ios: 'applewatch', android: 'watch', web: 'watch' },
  water: { ios: 'drop', android: 'water_drop', web: 'water_drop' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
  woman: { ios: 'figure.stand.dress', android: 'woman', web: 'woman' },
  yoga: { ios: 'figure.yoga', android: 'self_improvement', web: 'self_improvement' },
} satisfies Record<string, Extract<SymbolViewProps['name'], object>>;

export type IconName = keyof typeof ICONS;

type IconProps = {
  name: IconName;
  size?: number;
  color?: keyof ColorTokens;
  /** Heavier for an icon that stands alone as a button. */
  weight?: 'semibold' | 'bold';
};

/** Decorative by default; give the surrounding control an accessibility label instead. */
export function Icon({ name, size = 24, color = 'text', weight = 'semibold' }: IconProps) {
  const { colors } = useTheme();
  return (
    <SymbolView
      name={ICONS[name]}
      size={size}
      tintColor={colors[color]}
      weight={weight}
      accessible={false}
      importantForAccessibility="no"
    />
  );
}

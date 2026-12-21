import { MIN_HEALTHY_BMI, PACE_LEVELS } from '@shared/body/limits';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Note } from '@/components/ui/note';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ACTIVITY_FACTORS } from '@/body/body';
import { useLitersFormat, useNumberFormat } from '@/i18n/units';
import { useTheme } from '@/theme';

/**
 * Each figure the targets and zones are worked out with, and the work it comes from (ADR 0221).
 * The citations stay as published, in English; what each figure is for is translated. A figure
 * may rest on more than one.
 */
export const SOURCES = [
  {
    key: 'rest',
    links: [
      {
        citation: 'Mifflin et al., 1990. American Journal of Clinical Nutrition',
        url: 'https://doi.org/10.1093/ajcn/51.2.241',
      },
    ],
  },
  {
    key: 'activity',
    links: [
      {
        citation: 'FAO/WHO/UNU, 2004. Human energy requirements',
        url: 'https://www.fao.org/4/y5686e/y5686e00.htm',
      },
    ],
  },
  {
    key: 'pace',
    // Hall for the energy in a kilogram, Helms for losing, Iraki for gaining.
    links: [
      {
        citation: 'Hall, 2008. International Journal of Obesity',
        url: 'https://doi.org/10.1038/sj.ijo.0803720',
      },
      {
        citation: 'Helms et al., 2014. Journal of the International Society of Sports Nutrition',
        url: 'https://doi.org/10.1186/1550-2783-11-20',
      },
      {
        citation: 'Iraki et al., 2019. Sports',
        url: 'https://doi.org/10.3390/sports7070154',
      },
    ],
  },
  {
    key: 'lowest',
    links: [
      {
        citation: 'NHLBI, 1998. Clinical guidelines on overweight and obesity in adults',
        url: 'https://www.ncbi.nlm.nih.gov/books/NBK2003/',
      },
    ],
  },
  {
    key: 'healthyWeight',
    links: [
      {
        citation: 'WHO, 2000. Obesity: preventing and managing the global epidemic',
        url: 'https://iris.who.int/handle/10665/42330',
      },
    ],
  },
  {
    key: 'protein',
    links: [
      {
        citation: 'Jäger et al., 2017. ISSN position stand: protein and exercise',
        url: 'https://doi.org/10.1186/s12970-017-0177-8',
      },
    ],
  },
  {
    key: 'fatCarbs',
    links: [
      {
        citation:
          'Institute of Medicine, 2005. Dietary Reference Intakes for energy and macronutrients',
        url: 'https://doi.org/10.17226/10490',
      },
    ],
  },
  {
    key: 'water',
    links: [
      {
        citation: 'EFSA, 2010. Scientific Opinion on Dietary Reference Values for water',
        url: 'https://doi.org/10.2903/j.efsa.2010.1459',
      },
    ],
  },
  {
    key: 'heartRate',
    links: [
      {
        citation: 'Tanaka et al., 2001. Journal of the American College of Cardiology',
        url: 'https://doi.org/10.1016/S0735-1097(00)01054-8',
      },
    ],
  },
  {
    key: 'bodyFat',
    // The report for men, and the one for women.
    links: [
      {
        citation: 'Hodgdon & Beckett, 1984. Naval Health Research Center, report 84-11 (men)',
        url: 'https://apps.dtic.mil/sti/tr/pdf/ADA143890.pdf',
      },
      {
        citation: 'Hodgdon & Beckett, 1984. Naval Health Research Center, report 84-29 (women)',
        url: 'https://apps.dtic.mil/sti/tr/pdf/ADA146456.pdf',
      },
    ],
  },
] as const;

/**
 * The daily water, from drinks and food, that EFSA (2010) finds adequate for women and for men, in
 * millilitres: the guide the water goal starts within.
 */
export const WATER_GUIDE_ML = [2000, 2500] as const;

/**
 * How Benchbite works out the targets, the heart rate zones, the body fat it estimates and the
 * water goal, with a link to each source (App Review guideline 1.4.1): opened from the plan, the
 * daily goals, the zones, the body measurements, the water goal and the settings' Help.
 */
export function SourcesScreen() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const { format } = useNumberFormat();
  const liters = useLitersFormat();
  const factors = Object.values(ACTIVITY_FACTORS);
  // The figures the app keeps as constants come from them, so that the text cannot drift.
  const bodies: Record<(typeof SOURCES)[number]['key'], string> = {
    rest: t('sources.items.rest.body'),
    activity: t('sources.items.activity.body', {
      min: format(Math.min(...factors)),
      max: format(Math.max(...factors)),
    }),
    pace: t('sources.items.pace.body', {
      lose: format(PACE_LEVELS.losing[0]),
      gain: format(PACE_LEVELS.gaining[0]),
    }),
    lowest: t('sources.items.lowest.body'),
    healthyWeight: t('sources.items.healthyWeight.body', { bmi: format(MIN_HEALTHY_BMI) }),
    protein: t('sources.items.protein.body'),
    fatCarbs: t('sources.items.fatCarbs.body'),
    water: t('sources.items.water.body', {
      min: liters(WATER_GUIDE_ML[0]),
      max: liters(WATER_GUIDE_ML[1]),
    }),
    heartRate: t('sources.items.heartRate.body'),
    bodyFat: t('sources.items.bodyFat.body'),
  };

  return (
    <Screen onBack={() => router.back()} title={t('sources.title')}>
      <Text color="textMuted">{t('sources.intro')}</Text>
      {SOURCES.map(({ key, links }) => (
        <Card key={key}>
          <View style={{ gap: spacing.xs }}>
            <Text variant="bodyStrong" accessibilityRole="header">
              {t(`sources.items.${key}.title`)}
            </Text>
            <Text>{bodies[key]}</Text>
            {links.map(({ citation, url }) => (
              <Pressable
                key={url}
                accessibilityRole="link"
                accessibilityHint={t('sources.opensSource')}
                onPress={() => void Linking.openURL(url)}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.source,
                  { gap: spacing.xs, opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text variant="captionStrong" color="primaryText" style={styles.flex}>
                  {citation}
                </Text>
                <Icon name="link" size={14} color="primaryText" />
              </Pressable>
            ))}
          </View>
        </Card>
      ))}
      <Note tone="info" title={t('sources.notMedical.title')}>
        {t('sources.notMedical.body')}
      </Note>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  source: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: 2,
  },
});

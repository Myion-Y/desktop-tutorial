import type { MemoColorId } from './types';

export interface MemoColorTokens {
  bg: string;
  headerBg: string;
  border: string;
  text: string;
  mutedText: string;
  accent: string;
  checkboxBg: string;
}

export interface MemoColorDefinition {
  id: MemoColorId;
  nameKo: string;
  swatch: string;
  light: MemoColorTokens;
  dark: MemoColorTokens;
}

export const MEMO_COLORS: MemoColorDefinition[] = [
  {
    id: 'butter',
    nameKo: '버터',
    swatch: '#FBE88D',
    light: {
      bg: '#FFF6BF',
      headerBg: '#F9E88F',
      border: '#E5CE62',
      text: '#2B2412',
      mutedText: '#6E5E31',
      accent: '#9A6F00',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#3B3418',
      headerBg: '#463D1C',
      border: '#635627',
      text: '#F7EFCC',
      mutedText: '#C5B885',
      accent: '#F5C443',
      checkboxBg: '#2A2512',
    },
  },
  {
    id: 'apricot',
    nameKo: '살구',
    swatch: '#FFD5A6',
    light: {
      bg: '#FFEAD2',
      headerBg: '#FFD7AA',
      border: '#EAB880',
      text: '#312011',
      mutedText: '#785638',
      accent: '#B5540A',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#3E2B1B',
      headerBg: '#4A3320',
      border: '#69482C',
      text: '#FAE7D4',
      mutedText: '#CFAF91',
      accent: '#F7A25E',
      checkboxBg: '#2C1E13',
    },
  },
  {
    id: 'blush',
    nameKo: '블러쉬',
    swatch: '#F9C4D2',
    light: {
      bg: '#FFE2EA',
      headerBg: '#FCC9D7',
      border: '#E5A2B5',
      text: '#331A22',
      mutedText: '#7A4A59',
      accent: '#B42E57',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#3D222B',
      headerBg: '#492934',
      border: '#683949',
      text: '#FADDE6',
      mutedText: '#CFA0AE',
      accent: '#F286A5',
      checkboxBg: '#2A171D',
    },
  },
  {
    id: 'lavender',
    nameKo: '라벤더',
    swatch: '#D8C8FA',
    light: {
      bg: '#EDE4FF',
      headerBg: '#DFCEFF',
      border: '#BEAAE6',
      text: '#261D38',
      mutedText: '#5F4E82',
      accent: '#6338B8',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#2E2542',
      headerBg: '#372C4E',
      border: '#504073',
      text: '#EBE3FC',
      mutedText: '#B7A7D8',
      accent: '#B99BFF',
      checkboxBg: '#211A30',
    },
  },
  {
    id: 'sky',
    nameKo: '하늘',
    swatch: '#B9E1FF',
    light: {
      bg: '#E0F2FF',
      headerBg: '#C6E7FF',
      border: '#8FC3EB',
      text: '#152A3A',
      mutedText: '#436680',
      accent: '#0B63A8',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#1B3142',
      headerBg: '#213B4F',
      border: '#325976',
      text: '#DCF0FF',
      mutedText: '#97BBD6',
      accent: '#6CC0FF',
      checkboxBg: '#132330',
    },
  },
  {
    id: 'mint',
    nameKo: '민트',
    swatch: '#B6F0D8',
    light: {
      bg: '#DDF9ED',
      headerBg: '#C1F1DC',
      border: '#8BD1B3',
      text: '#132E23',
      mutedText: '#3F6E5A',
      accent: '#0C7A52',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#1A362B',
      headerBg: '#204134',
      border: '#326350',
      text: '#D8F5E9',
      mutedText: '#92C7B2',
      accent: '#5ED9A9',
      checkboxBg: '#12261E',
    },
  },
  {
    id: 'sage',
    nameKo: '세이지',
    swatch: '#CFE6BA',
    light: {
      bg: '#E8F3DC',
      headerBg: '#D5E9C2',
      border: '#A7C78B',
      text: '#1F2C14',
      mutedText: '#51693D',
      accent: '#42701B',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#26341D',
      headerBg: '#2E3F23',
      border: '#465F36',
      text: '#E4F0D9',
      mutedText: '#A8C293',
      accent: '#9BD26E',
      checkboxBg: '#1B2514',
    },
  },
  {
    id: 'sand',
    nameKo: '샌드',
    swatch: '#EADBC0',
    light: {
      bg: '#F6EEE0',
      headerBg: '#EADDC6',
      border: '#CBB999',
      text: '#2B241A',
      mutedText: '#695C49',
      accent: '#825F2C',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#332D24',
      headerBg: '#3E362B',
      border: '#5A4F3F',
      text: '#EFE7DA',
      mutedText: '#BFB29D',
      accent: '#D9BA84',
      checkboxBg: '#242019',
    },
  },
  {
    id: 'coral',
    nameKo: '코랄',
    swatch: '#FFC1B2',
    light: {
      bg: '#FFE1D9',
      headerBg: '#FFC8BA',
      border: '#E59F8E',
      text: '#361C16',
      mutedText: '#7D4F45',
      accent: '#BC3B21',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#3F231D',
      headerBg: '#4C2A23',
      border: '#6E3D33',
      text: '#FCDFD9',
      mutedText: '#D2A298',
      accent: '#FA8C74',
      checkboxBg: '#2C1814',
    },
  },
  {
    id: 'periwinkle',
    nameKo: '페리윙클',
    swatch: '#C5D1FF',
    light: {
      bg: '#E3E9FF',
      headerBg: '#CDD8FF',
      border: '#9BB0EC',
      text: '#19223B',
      mutedText: '#495A87',
      accent: '#3050B8',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#212A45',
      headerBg: '#283353',
      border: '#3C4D7D',
      text: '#E0E7FF',
      mutedText: '#A1B0DB',
      accent: '#8BA6FF',
      checkboxBg: '#171E32',
    },
  },
  {
    id: 'teal',
    nameKo: '틸',
    swatch: '#ACE5E5',
    light: {
      bg: '#DDF5F5',
      headerBg: '#BEEAEA',
      border: '#84C7C7',
      text: '#132C2E',
      mutedText: '#3F6A6D',
      accent: '#0A7478',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#183436',
      headerBg: '#1E3F41',
      border: '#2D5F62',
      text: '#D7F1F2',
      mutedText: '#90C3C5',
      accent: '#59D0D4',
      checkboxBg: '#112527',
    },
  },
  {
    id: 'lemon',
    nameKo: '레몬',
    swatch: '#EBF29B',
    light: {
      bg: '#F6F9CC',
      headerBg: '#EDF3AE',
      border: '#C9D26C',
      text: '#272A0F',
      mutedText: '#606635',
      accent: '#717B00',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#323518',
      headerBg: '#3D401D',
      border: '#595E2B',
      text: '#F0F3CE',
      mutedText: '#BCC18D',
      accent: '#D5E05B',
      checkboxBg: '#242611',
    },
  },
  {
    id: 'rose',
    nameKo: '로즈',
    swatch: '#F4C2E6',
    light: {
      bg: '#FCE3F5',
      headerBg: '#F6CBEC',
      border: '#DA9ECA',
      text: '#32182C',
      mutedText: '#75486A',
      accent: '#A32D87',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#3B2034',
      headerBg: '#47273E',
      border: '#66385A',
      text: '#F8DDF1',
      mutedText: '#CA9EC0',
      accent: '#EB82D1',
      checkboxBg: '#291624',
    },
  },
  {
    id: 'mist',
    nameKo: '미스트',
    swatch: '#D4DCE6',
    light: {
      bg: '#ECF1F6',
      headerBg: '#DCE4ED',
      border: '#B2C0CF',
      text: '#1D2530',
      mutedText: '#536173',
      accent: '#395575',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#242B34',
      headerBg: '#2B343F',
      border: '#414F5F',
      text: '#E3E9F0',
      mutedText: '#A5B3C4',
      accent: '#8EB2DB',
      checkboxBg: '#191F26',
    },
  },
  {
    id: 'graphite',
    nameKo: '그라파이트',
    swatch: '#6F7782',
    light: {
      bg: '#2A2F37',
      headerBg: '#22272E',
      border: '#434A56',
      text: '#F3F5F8',
      mutedText: '#B0B8C4',
      accent: '#FFD86B',
      checkboxBg: '#1E2228',
    },
    dark: {
      bg: '#22262C',
      headerBg: '#1B1E24',
      border: '#3A404B',
      text: '#F1F3F6',
      mutedText: '#A8B0BC',
      accent: '#FFD86B',
      checkboxBg: '#181B20',
    },
  },
  {
    id: 'paper',
    nameKo: '페이퍼',
    swatch: '#FFFFFF',
    light: {
      bg: '#FFFFFF',
      headerBg: '#F4F5F7',
      border: '#D7DCE3',
      text: '#1D2129',
      mutedText: '#5E6673',
      accent: '#2B5CE6',
      checkboxBg: '#FFFFFF',
    },
    dark: {
      bg: '#2B2E33',
      headerBg: '#23262B',
      border: '#424750',
      text: '#F2F4F7',
      mutedText: '#A6AEBA',
      accent: '#7CA3FF',
      checkboxBg: '#1E2024',
    },
  },
];

const COLOR_MAP = new Map<MemoColorId, MemoColorDefinition>(
  MEMO_COLORS.map((c) => [c.id, c]),
);

export function getMemoColorDefinition(id: MemoColorId): MemoColorDefinition {
  return COLOR_MAP.get(id) ?? MEMO_COLORS[0];
}

export function getMemoColorTokens(id: MemoColorId, isDark: boolean): MemoColorTokens {
  const def = getMemoColorDefinition(id);
  return isDark ? def.dark : def.light;
}

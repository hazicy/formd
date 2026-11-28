// Formd uses its own CommonMark worklet parser (`parser.ts`), so we stub out
// `@expensify/react-native-live-markdown`'s eager `parseExpensiMark` export to
// avoid pulling in `expensify-common` / workletized `html-entities`.
export default function parseExpensiMark() {
  'worklet';
  return [];
}

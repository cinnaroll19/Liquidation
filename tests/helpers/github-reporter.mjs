/* Shows each failed test as an annotation on the workflow page, readable without signing in. */
const esc = s => String(s).replace(/\x1b\[\d+m/g, '').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
export default async function* (events) {
  for await (const { type, data } of events) {
    if (type !== 'test:fail' || data.details.error?.failureType === 'subtestsFailed') continue;
    const e = data.details.error, cause = e?.cause ?? e;
    yield `::error title=${esc(data.name).replace(/[:,]/g, ' ')}::${esc(String(cause?.stack ?? cause?.message ?? cause).slice(0, 1500))}\n`;
  }
}

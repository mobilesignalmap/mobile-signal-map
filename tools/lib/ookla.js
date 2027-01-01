// The credit and the licence of everything made from Ookla's open data. It is CC BY-NC-SA 4.0, so it stays in folders of its own.

import { sourceOf } from './sources.js';

// What is in the files that sources.json names. Change these together with them.
const READ = '30 December 2026'; // the day we took them
export const SPEED_MONTHS = 'July to September 2026';
export const WORKS_YEAR = { from: '2025-10', to: '2026-09', months: 'October 2025 to September 2026' };

/** What the page needs to name the licence. */
export const licenceOf = (id) => {
  const { licence, licenceUrl, url } = sourceOf(id);
  return { licence, licenceUrl, url };
};

/** The words Ookla asks for, in the "Suggested Attribution" of its README. months: "July to September 2026". */
export const credit = (months) => 'Speedtest® by Ookla® Global Fixed and Mobile Network Performance Maps was accessed on '
  + `${READ} from AWS. Based on our analysis of Speedtest® by Ookla® Global Fixed and Mobile Network Performance Maps for `
  + `${months}. Ookla trademarks used under license and reprinted with permission.`;

/** The only thing that the estimate for the rest of the world takes from Ookla (see ../world/records.js). It has another license, so its folders say so. */
export const YES_OR_NO = 'Outside the Philippines, a tower is only used if Ookla has a speed test in the same square of about 40 km. There are no Ookla figures in this folder.';

/** The LICENSE.txt of a folder. */
export const notice = ({ title, months, changes }) => `${title}

${credit(months)}

Source: https://github.com/teamookla/ookla-open-data
On AWS: https://registry.opendata.aws/speedtest-global-performance/

LICENSE
Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)
https://creativecommons.org/licenses/by-nc-sa/4.0/

This license covers everything in this folder. The rest of the project has other licenses.

- Non-commercial use only.
- Include the credit above, link to the source and the license, and state your changes.
- Share adaptations under the same license.
- There is no warranty (section 5 of the license).

CHANGES
${changes}
Ookla has not reviewed or approved this.
`;

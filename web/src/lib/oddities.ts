/** Mistakes and surprises found in the source records, newest election first. Add to this list when a check turns one up. */
export interface Oddity {
  title: string
  text: string
}

export const ODDITIES: readonly Oddity[] = [
  {
    title: '2026: two runoffs about 20 votes off',
    text: 'In the Democratic runoffs for Lt. Governor and Attorney General, the state’s county report is three days older than its statewide one, and the two are about 20 votes apart. The map uses the county report.',
  },
  {
    title: '2022: exactly 10,000 extra votes in Harris County',
    text: 'The state’s canvass gives the Republican for Supreme Court, Place 3, exactly 10,000 more votes than the precincts add up to. Similar races on the same ballots fit the precincts, so the map uses the precincts.',
  },
  {
    title: '2022: exactly 5,000 missing in Galveston County',
    text: 'The canvass gives the Democrat for US House District 14 exactly 5,000 fewer votes than the precincts add up to. Again, the map uses the precincts.',
  },
  {
    title: '2022: about 1,100 more votes in Travis County',
    text: 'In each statewide race, the precinct returns have about 1,100 more Democratic votes in Travis County than the state’s canvass. No explanation has turned up. The map uses the precincts.',
  },
  {
    title: '1996: Ross Perot without a party',
    text: 'The precinct returns leave his party blank. He is shown as an independent.',
  },
  {
    title: '1993: a runoff on the wrong day',
    text: 'The state’s results page dates the US Senate runoff June 2. It was held on June 5.',
  },
]

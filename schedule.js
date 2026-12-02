/* Season schedule: the plan reads this to set each week's events.
   Edited by the "Add / change an event" form (Issues -> New issue), or by hand.
   One event per line, strict JSON: date (first day) and end (last day, multi-day only) as YYYY-MM-DD.
   type: dual | tournament | qualifier | state | nationals | meet | event | race
   label: optional short generic name (no school names). Duals are 7 PM varsity. */
window.GML_SCHEDULE = [
  {"date":"2026-12-01","type":"dual"},
  {"date":"2026-12-03","type":"dual"},
  {"date":"2026-12-08","type":"dual"},
  {"date":"2026-12-11","end":"2026-12-12","type":"tournament"},
  {"date":"2026-12-16","type":"dual"},
  {"date":"2026-12-18","end":"2026-12-19","type":"tournament"},
  {"date":"2027-01-06","type":"dual"},
  {"date":"2027-01-09","type":"tournament"},
  {"date":"2027-01-11","type":"dual"},
  {"date":"2027-01-16","type":"tournament","label":"Conference"},
  {"date":"2027-01-20","type":"dual"},
  {"date":"2027-01-22","end":"2027-01-23","type":"tournament"},
  {"date":"2027-01-26","type":"dual"},
  {"date":"2027-01-28","type":"dual"},
  {"date":"2027-01-30","type":"tournament"},
  {"date":"2027-02-02","type":"dual"},
  {"date":"2027-02-12","end":"2027-02-13","type":"qualifier","label":"Districts"},
  {"date":"2027-02-25","end":"2027-02-27","type":"state","label":"State"},
  {"date":"2027-03-11","end":"2027-03-14","type":"nationals","label":"Nationals"}
];

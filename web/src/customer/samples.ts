// Sample statements served from web/public/samples/ (written by scripts/export_samples.py; samples/README.md says
// what Caliber did with each one when it was run through the upload service).
export type Sample = { file: string; title: string; line: string };

export const SAMPLES: Sample[] = [
  { file: 'mesquite-freight_fuel-card_2026-08-27.csv', title: 'Fuel card statement, Aug 27', line: "One day of fuel-card charges for the whole fleet, as the card provider exports them each morning." },
  { file: 'mesquite-freight_tolls_2026-08-27.csv', title: 'Toll statement, Aug 27', line: "One day of toll charges, matched to trucks by plate." },
  { file: 'mesquite-freight_repair-invoices_2026-08-27.csv', title: 'Repair invoices, Aug 27', line: 'Invoices from repair shops and parts vendors, checked against contracts and purchase orders.' },
  { file: 'mesquite-freight_fuel-card_truck-29_2026-08-31.csv', title: 'Try it: two fills for Truck 29', line: 'A clean fill at the San Antonio terminal and one at a pump in Luling at the same hour.' },
];

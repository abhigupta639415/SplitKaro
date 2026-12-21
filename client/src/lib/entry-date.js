export function latestEntryDate(now = new Date()) {
  const limit = new Date(now);
  const month = limit.getMonth();
  limit.setFullYear(limit.getFullYear() + 1);
  // For February 29, keep the limit in February when next year isn't a leap year.
  if (limit.getMonth() !== month) limit.setDate(0);
  return limit.toLocaleDateString('en-CA');
}

export function entryDateError(date, limit) {
  // Date inputs can return years with more than four digits.
  return date.length > limit.length || date > limit ? 'Choose a date no more than one year from today' : null;
}

/// Mirror the public staff password requirements without silently trimming.
String? passwordError(String value) {
  if (value != value.trim()) return 'Remove spaces at the start and end.';
  if (value.length < 8 ||
      value.length > 128 ||
      !RegExp('[A-Z]').hasMatch(value) ||
      !RegExp('[a-z]').hasMatch(value) ||
      !RegExp('[0-9]').hasMatch(value)) {
    return 'Use 8–128 characters with upper and lower case letters and a number.';
  }
  return null;
}

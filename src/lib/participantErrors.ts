/** Error codes raised by the database functions -> short messages a participant can act on. */
const MESSAGES: Record<string, string> = {
  event_not_live: 'The presenter has paused or not started the session.',
  slide_closed: 'Submissions are closed for this question.',
  empty_response: 'Type something first.',
  too_long: 'That is too long. Please shorten it.',
  not_allowed: 'That text is not allowed. Please rephrase it.',
  limit_reached: 'You have reached the limit for this question.',
  duplicate_response: 'You already sent that one.',
  already_submitted: 'Your answer is already recorded.',
  invalid_response: 'That answer is not valid. Please try again.',
  rate_limited: 'You are going too fast. Wait a few seconds.',
  time_up: 'Time is up for this question.',
  name_required: 'This question needs your name. Rejoin with a name to ask it.',
  already_voted: 'You already voted for this.',
  own_question: 'You cannot upvote your own question.',
  not_found: 'That question is no longer available.',
  network: 'No connection. Check your internet and try again.',
}

export const JOIN_MESSAGES: Record<string, string> = {
  invalid_pin: 'Enter the 6-digit PIN shown on the screen.',
  not_found: 'We could not find a live session with that PIN. Check it, or ask the presenter.',
  too_many_attempts: 'Too many wrong attempts. Wait a few minutes and try again.',
  full: 'This session is full.',
  name_too_long: 'Keep your name under 40 characters.',
  name_not_allowed: 'Please choose a different name.',
}

export function friendlyError(code: string): string {
  return MESSAGES[code] ?? 'Something went wrong. Please try again.'
}

export type PatternLessonText = {
  meaning: string;
  trend: string;
  when: string;
};

export const PATTERN_LESSONS: Record<string, PatternLessonText> = {
  double_bottom: {
    meaning:
      "A double bottom is a W. Price falls to a low, rallies, then comes back to about the same low and holds. The peak between those two lows is the neckline.",
    trend:
      "It follows a decline. It is a reversal: the drop has stalled, and a close above the neckline is the sign that an uptrend may be starting. While the second low is still in place and price is under the neckline, it has not called that turn.",
    when:
      "Use it after a clear drop, when the two lows sit close in price and the bounce between them is visible. Treat it as confirmed only after a close through the neckline. A second low that breaks well below the first is not this pattern. This app matches the two lows within 3%.",
  },
  double_top: {
    meaning:
      "A double top is an M. Price rises to a high, falls, then comes back to about the same high and fails. The trough between those two highs is the neckline.",
    trend:
      "It follows a rise. It is a reversal: the climb has stalled, and a close below the neckline is the sign that a downtrend may be starting. While the second high is in place and price is still above the neckline, it has not called that turn.",
    when:
      "Use it after a clear rise, when the two highs sit close in price and the dip between them is visible. Treat it as confirmed only after a close through the neckline. A second high that breaks well above the first is not this pattern. This app matches the two highs within 3%.",
  },
  head_and_shoulders: {
    meaning:
      "Head and shoulders has three highs. The middle high, the head, is clearly higher than the two shoulders. The neckline runs through the two troughs between them.",
    trend:
      "It follows a rise. It is a reversal: buyers made one last higher high, then failed to hold the right shoulder. A close below the neckline is the sign that a downtrend may be starting.",
    when:
      "Use it after an advance, when the head clears the higher shoulder by at least 3% and the two shoulders sit within 3% of each other. Treat it as confirmed only after a close through the neckline.",
  },
  inverse_head_and_shoulders: {
    meaning:
      "Inverse head and shoulders has three lows. The middle low, the head, is clearly lower than the two shoulders. The neckline runs through the two peaks between them.",
    trend:
      "It follows a decline. It is a reversal: sellers made one last lower low, then failed to hold the right shoulder down. A close above the neckline is the sign that an uptrend may be starting.",
    when:
      "Use it after a decline, when the head sits at least 3% below the lower shoulder and the two shoulders sit within 3% of each other. Treat it as confirmed only after a close through the neckline.",
  },
  triple_top: {
    meaning:
      "A triple top has three highs at nearly the same price, with two declines between them. The neckline runs through those two troughs.",
    trend:
      "It follows a rise. It is a reversal: price tried the same ceiling three times and failed. A close below the neckline is the sign that a downtrend may be starting.",
    when:
      "Use it after an advance, when the three highs sit close in price and both dips are visible. Treat it as confirmed only after a close through the neckline. This app matches the highs within 3%.",
  },
  triple_bottom: {
    meaning:
      "A triple bottom has three lows at nearly the same price, with two rallies between them. The neckline runs through those two peaks.",
    trend:
      "It follows a decline. It is a reversal: price tried the same floor three times and held. A close above the neckline is the sign that an uptrend may be starting.",
    when:
      "Use it after a decline, when the three lows sit close in price and both bounces are visible. Treat it as confirmed only after a close through the neckline. This app matches the lows within 3%.",
  },
  bull_flag: {
    meaning:
      "A bull flag is a sharp rise, the pole, followed by a short downward drift in a narrow channel, the flag. There is no horizontal neckline.",
    trend:
      "It is a continuation of the rise. The drift is a pause. A close through the top of the channel is the sign that the rise may continue.",
    when:
      "Use it after a pole of at least 8%, when the drift retraces at most half of that pole and the two flag lines stay roughly parallel. Treat it as confirmed only after a close through the top of the channel.",
  },
  bear_flag: {
    meaning:
      "A bear flag is a sharp drop, the pole, followed by a short upward drift in a narrow channel, the flag.",
    trend:
      "It is a continuation of the drop. The drift is a pause. A close through the bottom of the channel is the sign that the drop may continue.",
    when:
      "Use it after a pole of at least 8%, when the drift retraces at most half of that pole and the two flag lines stay roughly parallel. Treat it as confirmed only after a close through the bottom of the channel.",
  },
  bull_pennant: {
    meaning:
      "A bull pennant is a sharp rise, then a short triangle whose highs fall and whose lows rise.",
    trend:
      "It is a continuation of the rise. The small triangle is a pause. A close through the upper line is the sign that the rise may continue.",
    when:
      "Use it after a pole of at least 8%, when the pause converges and retraces at most half of the pole. Treat it as confirmed only after a close through the upper line.",
  },
  bear_pennant: {
    meaning:
      "A bear pennant is a sharp drop, then a short triangle whose highs fall and whose lows rise.",
    trend:
      "It is a continuation of the drop. The small triangle is a pause. A close through the lower line is the sign that the drop may continue.",
    when:
      "Use it after a pole of at least 8%, when the pause converges and retraces at most half of the pole. Treat it as confirmed only after a close through the lower line.",
  },
  ascending_triangle: {
    meaning:
      "An ascending triangle has highs that stall near one price and lows that rise toward that price. The flat highs are the line to watch.",
    trend:
      "It usually continues a rise, though the same shape can appear after other moves. A close above the flat highs is the sign that price may leave the triangle upward.",
    when:
      "Use it when the highs stay within 3% of each other and the lows rise by at least 3%. Treat it as confirmed only after a close through the flat highs.",
  },
  descending_triangle: {
    meaning:
      "A descending triangle has lows that stall near one price and highs that fall toward that price. The flat lows are the line to watch.",
    trend:
      "It usually continues a drop, though the same shape can appear after other moves. A close below the flat lows is the sign that price may leave the triangle downward.",
    when:
      "Use it when the lows stay within 3% of each other and the highs fall by at least 3%. Treat it as confirmed only after a close through the flat lows.",
  },
  symmetrical_triangle: {
    meaning:
      "A symmetrical triangle has falling highs and rising lows, so the two lines converge. There is no single flat neckline.",
    trend:
      "It is a pause. The break can go either way. A close through either line is the sign that price has left the triangle.",
    when:
      "Use it when both sides move by at least 3% and the range narrows. Treat it as confirmed only after a close outside one of the two lines.",
  },
  cup_and_handle: {
    meaning:
      "A cup and handle is a rounded decline and recovery, then a small dip near the prior high. The lip of the cup is the line to watch.",
    trend:
      "It follows a rise and is usually a continuation. A close above the lip is the sign that the rise may continue.",
    when:
      "Use it when the cup from lip to lip spans at least 90 sessions. This scan reads 180 sessions. Treat it as confirmed only after a close through the lip. The handle should stay a small dip, not a second deep cup.",
  },
  rectangle: {
    meaning:
      "A rectangle is a range: highs stall near one price and lows stall near a lower price. The top and bottom of the box are the two boundaries.",
    trend:
      "It is a pause. The break can go either way. A close through either line is the sign that price has left the range.",
    when:
      "Use it when both the highs and the lows stay within 3%, and the range is at least 6% tall. A flatter range does not count. Treat it as confirmed only after a close outside the box.",
  },
  rounding_bottom: {
    meaning:
      "A rounding bottom is a slow rounded decline that turns into a slow recovery, a wide U. The left lip of the round is the line to watch.",
    trend:
      "It follows a decline. It is a reversal that builds slowly. A close above the left lip is the sign that an uptrend may be starting.",
    when:
      "Use it when the turn is gradual, not a sharp V. Treat it as confirmed only after a close through the left lip.",
  },
  rounding_top: {
    meaning:
      "A rounding top is a slow rounded rise that turns into a slow decline, a wide dome. The left lip of the dome is the line to watch.",
    trend:
      "It follows a rise. It is a reversal that builds slowly. A close below the left lip is the sign that a downtrend may be starting.",
    when:
      "Use it when the turn is gradual. A single spike is too sharp to count. Treat it as confirmed only after a close through the left lip.",
  },
  falling_wedge: {
    meaning:
      "A falling wedge has highs and lows that both fall, while the two lines converge.",
    trend:
      "It often follows a decline and can reverse it. A close through the upper line is the sign that price may leave the wedge upward.",
    when:
      "Use it when both lines fall and the range narrows. Treat it as confirmed only after a close through the upper line.",
  },
  rising_wedge: {
    meaning:
      "A rising wedge has highs and lows that both rise, while the two lines converge.",
    trend:
      "It often follows a rise and can reverse it. A close through the lower line is the sign that price may leave the wedge downward.",
    when:
      "Use it when both lines rise and the range narrows. Treat it as confirmed only after a close through the lower line.",
  },
  broadening: {
    meaning:
      "A broadening formation, or megaphone, has rising highs and falling lows, so the range gets wider.",
    trend:
      "It is an unstable range. A close through either line is the sign that price has left the megaphone. Higher highs with flat lows are not this shape.",
    when:
      "Use it when the range widens to at least 125% of where it started. Treat it as confirmed only after a close outside one of the two lines.",
  },
  ascending_channel: {
    meaning:
      "An ascending channel has highs and lows that both rise, with the two lines staying about parallel.",
    trend:
      "It follows a rise. Price is climbing inside the channel. A close through the upper line is the sign that the rise may extend. A close back through the lower line is a warning that the channel has failed.",
    when:
      "Use it when both lines rise and stay roughly parallel. When the lines converge, the shape is a rising wedge instead. This app treats a close through the upper line as confirmed.",
  },
  descending_channel: {
    meaning:
      "A descending channel has highs and lows that both fall, with the two lines staying about parallel.",
    trend:
      "It follows a decline. Price is falling inside the channel. A close through the lower line is the sign that the decline may extend.",
    when:
      "Use it when both lines fall and stay roughly parallel. When the lines converge, the shape is a falling wedge instead. This app treats a close through the lower line as confirmed.",
  },
  volatility_contraction: {
    meaning:
      "A volatility contraction is a rise into a base, then three or four pullbacks. Each pullback is shallower than the one before, the highs step down, and the lows step up. The pivot is the high of the last pullback.",
    trend:
      "It follows a rise. It is a continuation: the swings get tighter while price holds a higher low. A close through the pivot is the sign that the rise may continue. While price is still under that high, the contraction has not finished.",
    when:
      "Use it after a rise of at least 8% into the base, when the first pullback is 10–40% deep, each later pullback is at most 75% as deep as the one before, and the last is at most 12%. The series needs at least 15 sessions. Treat it as confirmed only after a close through the last high.",
  },
};

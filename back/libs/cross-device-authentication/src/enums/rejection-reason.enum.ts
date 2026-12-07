export enum RejectionReason {
  // The reviewer said that none of the series matches the new device
  REJECTED_BY_REVIEWER = "rejected_by_reviewer",
  // The reviewer selected a decoy instead of the series of the new device
  WRONG_EMOJIS_SELECTED = "wrong_emojis_selected",
}

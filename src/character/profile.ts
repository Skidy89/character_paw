import { parseResponse, type Requester } from "../requester";
import {
  isArray,
  isBoolean,
  isInteger,
  isNullString,
  isNumber,
  isRecord,
  isString,
  readField,
} from "../utils/utils";

export interface ProfileAccount {
  name: string;
  avatarType: string;
  avatarFileName: string | null;
  onboardingComplete: boolean;
  mobileOnboardingComplete: number;
}

export interface ProfileData {
  id: number | bigint;
  username: string;
  firstName: string | null;
  account: ProfileAccount;
  isStaff: boolean;
  subscription: unknown;
  entitlements: unknown[];
  isHuman: boolean;
  name: string;
  email: string;
  dateJoined: string;
  needsToAcknowledgePolicy: boolean;
  suspendedUntil: string | null;
  hiddenCharacters: unknown[];
  blockedUsers: unknown[];
  bio: string | null;
  interests: unknown;
  dateOfBirth: string | null;
}

function parseProfile(response: unknown): ProfileData {
  if (!isRecord(response)) {
    throw new Error("Invalid response: the profile is not an object");
  }
  const profile = readField(response, "user", isRecord);
  const user = readField(profile, "user", isRecord);
  const account = readField(user, "account", isRecord);
  return {
    id: readField(user, "id", isInteger),
    username: readField(user, "username", isString),
    firstName: readField(user, "first_name", isNullString),
    account: {
      name: readField(account, "name", isString),
      avatarType: readField(account, "avatar_type", isString),
      avatarFileName: readField(account, "avatar_file_name", isNullString),
      onboardingComplete: readField(account, "onboarding_complete", isBoolean),
      mobileOnboardingComplete: readField(
        account,
        "mobile_onboarding_complete",
        isNumber,
      ),
    },
    isStaff: readField(user, "is_staff", isBoolean),
    subscription: user["subscription"],
    entitlements: readField(user, "entitlements", isArray),
    isHuman: readField(profile, "is_human", isBoolean),
    name: readField(profile, "name", isString),
    email: readField(profile, "email", isString),
    dateJoined: readField(profile, "date_joined", isString),
    needsToAcknowledgePolicy: readField(
      profile,
      "needs_to_acknowledge_policy",
      isBoolean,
    ),
    suspendedUntil: readField(profile, "suspended_until", isNullString),
    hiddenCharacters: readField(profile, "hidden_characters", isArray),
    blockedUsers: readField(profile, "blocked_users", isArray),
    bio: readField(profile, "bio", isNullString),
    interests: profile["interests"],
    dateOfBirth: readField(profile, "date_of_birth", isNullString),
  };
}

export class Profile {
  data: ProfileData | undefined = undefined;

  constructor(private readonly requester: Requester) {}

  async refreshProfile(): Promise<void> {
    const request = await this.requester.request(
      "https://plus.character.ai/chat/user/",
      {
        method: "GET",
        includeAuthorization: true,
      },
    );
    if (request instanceof Error) {
      throw new Error(`Failed to refresh profile: ${request.message}`);
    }
    this.data = parseProfile(await parseResponse(request));
  }
  requireData(): ProfileData {
    if (this.data === undefined) {
      throw new Error("You must be authenticated to do this");
    }
    return this.data;
  }
  get getProfile(): ProfileData | undefined {
    return this.data;
  }
}

import { SignUpForm } from "../../../src/components/SignUpForm";

/** "Just me" — a one-person workspace. The server makes it under the Personal
 *  industry and keeps it inactive, so no list of companies shows it. */
export default function PersonalSignUp() {
  return <SignUpForm kind="PERSONAL" />;
}

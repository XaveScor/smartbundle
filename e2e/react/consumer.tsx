import * as React from "react";
import Greeting, {
  Greeting as NamedGreeting,
  type GreetingProps,
} from "smartbundle-react-matrix";

const props: GreetingProps = {
  name: "Ada",
  mood: "excited",
  children: <span>child</span>,
};
const inferred: React.ComponentProps<typeof NamedGreeting> = props;
const ref = React.createRef<HTMLDivElement>();
export const view: React.ReactElement = <Greeting {...inferred} ref={ref} />;
export const namedView: React.ReactElement = (
  <NamedGreeting name="Grace">hello</NamedGreeting>
);

// These must remain errors: untyped or weakened declarations make the
// expected-error directives fail, so a successful compile is meaningful.
// @ts-expect-error name is a required prop
const missingName = <Greeting />;
// @ts-expect-error mood is a literal union, not an arbitrary string
const wrongMood = <NamedGreeting name="Ada" mood="unknown" />;
// @ts-expect-error the forwarded ref must target a div
const wrongRef = <Greeting name="Ada" ref={React.createRef<HTMLButtonElement>()} />;

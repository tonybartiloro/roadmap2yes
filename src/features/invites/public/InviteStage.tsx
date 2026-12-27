import { InviteLayer, type InviteStageProps } from "./InviteLayer";
import { Loading } from "./Loading";

export { ReviewInviteButton, useReportAnswered, type InviteStageProps, type InviteTestHooks } from "./InviteLayer";

/**
 * The invitation over the answers page. The loading drawings are made here, on the server, and handed to the layer
 * (client) as they are: a guest downloads no script for them, only the markup of the style of this link.
 */
export function InviteStage(props: Omit<InviteStageProps, "loadings">) {
  return (
    <InviteLayer
      {...props}
      loadings={props.invitations.map((content) => (
        <Loading key={content.event} content={content} />
      ))}
    />
  );
}

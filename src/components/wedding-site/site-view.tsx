import { InvitationEntry } from "@/components/wedding-site/invitation-entry";
import { SiteCover } from "@/components/wedding-site/site-cover";
import type { SiteContent } from "@/modules/wedding-site/schema";

export function WeddingSiteView({ content, preview = false }: { content: SiteContent; preview?: boolean }) {
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: content.timezone, dateStyle: "long" });
  const eventTime = new Intl.DateTimeFormat("en-IN", { timeZone: content.timezone, dateStyle: "medium", timeStyle: "short" });
  const section = (id: string) => preview ? "preview-" + id : id;
  const showWelcome = Boolean(content.welcome), showTravel = Boolean(content.location || content.travel);
  const hasCeremonies = content.ceremonies.length > 0;
  const Title = preview ? "h3" : "h1";
  const Heading = preview ? "h4" : "h2";
  return <div className="public-wedding-site">
    <header className="public-site-hero">
      {content.coverUrl && <SiteCover url={content.coverUrl} description={content.coverAlt} />}
      <div>
        <p><time dateTime={content.startAt}>{date.format(new Date(content.startAt))}</time></p>
        <Title>{content.headline}</Title>
        {content.tagline && <p>{content.tagline}</p>}
        {content.location && <p>{content.location}</p>}
      </div>
    </header>
    <nav className="public-site-navigation" aria-label={preview ? "Preview sections" : "Wedding website sections"}>
      {showWelcome && <a href={"#" + section("welcome")}>Welcome</a>}
      {hasCeremonies && <a href={"#" + section("ceremonies")}>Ceremonies</a>}
      {showTravel && <a href={"#" + section("travel")}>Travel</a>}
      <a href={"#" + section("invitation")}>Invitation &amp; RSVP</a>
    </nav>
    <div className="public-site-content">
      {showWelcome && <section id={section("welcome")} className="public-site-card">
        <Heading>Welcome</Heading><p className="public-site-message">{content.welcome}</p>
      </section>}
      {hasCeremonies && <section id={section("ceremonies")} className="public-site-card">
        <Heading>Public ceremonies</Heading>
        <ol className="public-site-ceremonies">{content.ceremonies.map((ceremony, index) => <li key={ceremony.startAt + ":" + index}>
          <strong>{ceremony.name}</strong>
          <p>{eventTime.formatRange(new Date(ceremony.startAt), new Date(ceremony.endAt))}</p>
          {ceremony.venue && <p>{ceremony.venue}</p>}
          {ceremony.address && <p>{ceremony.address}</p>}
        </li>)}</ol>
      </section>}
      {showTravel && <section id={section("travel")} className="public-site-card">
        <Heading>Destination &amp; travel</Heading>
        {content.location && <p><strong>{content.location}</strong></p>}
        {content.travel && <p className="public-site-message">{content.travel}</p>}
      </section>}
      <section id={section("invitation")} className="public-site-card public-site-invite">
        <Heading>Have an invitation?</Heading>
        <p>Use the private link from your hosts to see your personal itinerary and RSVP.</p>
        {!preview && <InvitationEntry />}
      </section>
    </div>
  </div>;
}

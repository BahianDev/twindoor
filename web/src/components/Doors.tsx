/** The brand in one picture: two doors open on the deposit, which belongs to neither yet. */
export function Doors({ amount }: { amount: string }) {
  return (
    <figure className="doors">
      <div className="doorway">
        <p>
          <strong>{amount}</strong> held for both
        </p>
        <span className="leaf leaf-tenant" aria-hidden="true">
          <i />
          <i />
        </span>
        <span className="leaf leaf-landlord" aria-hidden="true">
          <i />
          <i />
        </span>
      </div>
      <span className="doorstep" aria-hidden="true" />
      <figcaption>
        <span className="side side-tenant">Tenant</span>
        <span className="side side-landlord">Landlord</span>
      </figcaption>
    </figure>
  )
}

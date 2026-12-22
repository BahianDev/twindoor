//! Interfaces rebuild an agreement's history from these events.
use super::*;
use soroban_sdk::{testutils::Events as _, Event};

impl Setup {
    /// Events the escrow published in the last call.
    fn assert_events(&self, expected: &[&dyn ToXdr]) {
        let published = self.env.events().all();
        let published = published.filter_by_contract(&self.escrow.address);
        assert_eq!(published.events().len(), expected.len());
        for (actual, expected) in published.events().iter().zip(expected) {
            assert_eq!(*actual, expected.xdr(self));
        }
    }
}

trait ToXdr {
    fn xdr(&self, s: &Setup) -> soroban_sdk::xdr::ContractEvent;
}

impl<T: Event> ToXdr for T {
    fn xdr(&self, s: &Setup) -> soroban_sdk::xdr::ContractEvent {
        self.to_xdr(&s.env, &s.escrow.address)
    }
}

#[test]
fn a_disputed_agreement_tells_its_whole_story() {
    let s = setup();
    let id = s.try_create(&s.terms()).unwrap();
    s.assert_events(&[&events::Created {
        id,
        landlord: s.landlord.clone(),
        tenant: s.tenant.clone(),
        resolver: s.resolver.clone(),
        deposit: DEPOSIT,
    }]);

    s.env.mock_all_auths();
    s.escrow.accept(&id, &s.hash(1), &Some(s.hash(8)));
    s.assert_events(&[&events::Activated {
        id,
        entry_notes: Some(s.hash(8)),
    }]);

    s.request_end(id, &s.landlord);
    let by_landlord = events::EndRequested {
        id,
        by: s.landlord.clone(),
    };
    s.assert_events(&[&by_landlord]);
    s.request_end(id, &s.tenant);
    let by_tenant = events::EndRequested {
        id,
        by: s.tenant.clone(),
    };
    let closing = events::Closing {
        id,
        yield_amount: 0,
        deadline: START + PROPOSAL,
    };
    s.assert_events(&[&by_tenant, &closing]);

    s.record_exit(id, &s.tenant, &s.hash(4)).unwrap();
    s.assert_events(&[&events::ExitInspectionRecorded {
        id,
        by: s.tenant.clone(),
        hash: s.hash(4),
    }]);

    s.propose(id, &s.claims(&[100, 200]));
    s.assert_events(&[&events::Proposed {
        id,
        claimed: 300,
        deadline: START + RESPONSE,
    }]);

    s.respond(id, &s.answers(&[20, 200]));
    let responded = events::Responded { id, accepted: 220 };
    let disputed = events::Disputed {
        id,
        contested: 80,
        deadline: START + DECISION,
    };
    s.assert_events(&[&responded, &disputed]);

    s.decide(id, &s.amounts(&[50, 200]));
    let decided = events::Decided {
        id,
        awarded: 30,
        rationale: s.hash(9),
    };
    let settled = events::Settled {
        id,
        paid_to_tenant: DEPOSIT - 250,
        paid_to_landlord: 250,
    };
    s.assert_events(&[&decided, &settled]);
}

#[test]
fn cancelling_and_timeouts_are_published() {
    let s = setup();
    let id = s.try_create(&s.terms()).unwrap();
    s.env.mock_all_auths();
    s.escrow.cancel(&id);
    s.assert_events(&[&events::Cancelled { id }]);

    let id = s.closing();
    s.wait(PROPOSAL);
    s.timeout(id).unwrap();
    let timed_out = events::TimedOut {
        id,
        missed: Status::Closing,
    };
    let settled = events::Settled {
        id,
        paid_to_tenant: DEPOSIT + YIELD,
        paid_to_landlord: 0,
    };
    s.assert_events(&[&timed_out, &settled]);
}

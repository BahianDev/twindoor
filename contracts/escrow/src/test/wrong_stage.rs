//! No action works outside its stage. Two agreements are open at once and the
//! other one's money sits in the same token balance, so a payment made twice
//! would come out of it.
use super::*;

const ACTIONS: [(&str, &[Status]); 7] = [
    ("cancel", &[Status::Created]),
    ("accept", &[Status::Created]),
    ("request_end", &[Status::Active]),
    ("record_exit_inspection", &[Status::Closing]),
    ("propose", &[Status::Closing]),
    ("respond", &[Status::Proposed]),
    ("decide", &[Status::Disputed]),
];

const CLAIMED: i128 = 1_000 * UNIT;
const ACCEPTED: i128 = 400 * UNIT;
const AWARDED: i128 = 600 * UNIT;

impl Setup {
    /// Everyone signs anything here, so only the stage can stop the call.
    fn act(&self, action: &str, id: u32) -> Result<(), Error> {
        fn outcome<T, E>(result: Answered<T, E>) -> Result<(), Error> {
            match result {
                Ok(_) => Ok(()),
                other => Err(error(other)),
            }
        }
        self.env.mock_all_auths();
        // As many values as there are items, so nothing else can reject them.
        let items = self.escrow.get(&id).items.len();
        let answers = self.answers(&[ACCEPTED][..items as usize]);
        let awarded = self.amounts(&[AWARDED][..items as usize]);
        let escrow = &self.escrow;
        match action {
            "cancel" => outcome(escrow.try_cancel(&id)),
            "accept" => outcome(escrow.try_accept(&id, &self.hash(1), &None)),
            "request_end" => outcome(escrow.try_request_end(&id, &self.landlord)),
            "record_exit_inspection" => {
                outcome(escrow.try_record_exit_inspection(&id, &self.landlord, &self.hash(3)))
            }
            "propose" => outcome(escrow.try_propose(&id, &self.claims(&[CLAIMED]))),
            "propose nothing" => outcome(escrow.try_propose(&id, &self.claims(&[]))),
            "respond" => outcome(escrow.try_respond(&id, &answers)),
            "decide" => outcome(escrow.try_decide(&id, &awarded, &self.hash(9))),
            _ => unreachable!(),
        }
    }

    /// Every balance and both agreements.
    fn snapshot(&self, ids: [u32; 2]) -> ([i128; 4], [Agreement; 2], [i128; 2]) {
        (
            [
                &self.tenant,
                &self.landlord,
                &self.escrow.address,
                &self.vault.address,
            ]
            .map(|holder| self.token.balance(holder)),
            ids.map(|id| self.escrow.get(&id)),
            ids.map(|id| self.escrow.current_value(&id)),
        )
    }

    fn assert_only_stage_actions_work(&self, id: u32, other: u32) {
        let status = self.escrow.get(&id).status;
        let before = self.snapshot([id, other]);
        for (action, stages) in ACTIONS {
            if !stages.contains(&status) {
                let result = self.act(action, id);
                assert_eq!(result, Err(Error::WrongStatus), "{action} in {status:?}");
            }
        }
        if status != Status::Closing {
            let result = self.act("propose nothing", id);
            assert_eq!(result, Err(Error::WrongStatus), "empty in {status:?}");
        }
        if matches!(
            status,
            Status::Created | Status::Active | Status::Settled | Status::Cancelled
        ) {
            assert_eq!(self.timeout(id), Err(Error::WrongStatus));
        }
        assert_eq!(self.snapshot([id, other]), before, "in {status:?}");
    }

    /// An agreement whose whole deposit waits in the escrow's own balance.
    fn neighbour(&self) -> u32 {
        let id = self.closing();
        self.token.mint(&self.tenant, &DEPOSIT);
        id
    }

    /// The neighbour can still collect everything, and nothing is left over.
    fn assert_neighbour_is_whole(&self, other: u32) {
        let before = self.token.balance(&self.tenant);
        self.propose(other, &self.claims(&[]));
        assert_eq!(
            self.token.balance(&self.tenant) - before,
            DEPOSIT + self.escrow.get(&other).yield_amount
        );
        assert_eq!(self.token.balance(&self.escrow.address), 0);
    }
}

#[test]
fn no_action_works_outside_its_stage() {
    let s = setup();
    let other = s.neighbour();
    let id = s.try_create(&s.terms()).unwrap();
    let mut seen = [Status::Created; 6];
    for (stage, action) in [
        "accept",
        "request_end",
        "propose",
        "respond",
        "decide",
        "end of the line",
    ]
    .into_iter()
    .enumerate()
    {
        seen[stage] = s.escrow.get(&id).status;
        s.assert_only_stage_actions_work(id, other);
        if stage < 5 {
            if action == "request_end" {
                s.wait(LEASE);
            }
            // Doing it works, and doing it again right away does not.
            assert_eq!(s.act(action, id), Ok(()), "{action}");
            let after = s.snapshot([id, other]);
            assert_eq!(s.act(action, id), Err(Error::WrongStatus), "{action} twice");
            assert_eq!(s.snapshot([id, other]), after, "{action} twice");
        }
    }
    assert_eq!(
        seen,
        [
            Status::Created,
            Status::Active,
            Status::Closing,
            Status::Proposed,
            Status::Disputed,
            Status::Settled,
        ]
    );
    s.assert_neighbour_is_whole(other);
}

#[test]
fn nothing_works_after_any_ending() {
    let endings: [fn(&Setup, u32); 5] = [
        |s, id| {
            s.propose(id, &s.claims(&[]));
        },
        |s, id| {
            s.propose(id, &s.claims(&[CLAIMED]));
            s.respond(id, &s.answers(&[CLAIMED]));
        },
        |s, id| {
            s.wait(PROPOSAL);
            s.timeout(id).unwrap();
        },
        |s, id| {
            s.propose(id, &s.claims(&[CLAIMED]));
            s.wait(RESPONSE);
            s.timeout(id).unwrap();
            s.wait(DECISION);
            s.timeout(id).unwrap();
        },
        |s, id| {
            s.propose(id, &s.claims(&[CLAIMED]));
            s.respond(id, &s.answers(&[ACCEPTED]));
            s.wait(DECISION);
            s.timeout(id).unwrap();
        },
    ];
    for end in endings {
        let s = setup();
        let other = s.neighbour();
        let id = s.closing();
        end(&s, id);
        assert_eq!(s.escrow.get(&id).status, Status::Settled);
        s.assert_only_stage_actions_work(id, other);
        s.assert_neighbour_is_whole(other);
    }
}

#[test]
fn nothing_works_after_cancelling() {
    let s = setup();
    let other = s.neighbour();
    let id = s.try_create(&s.terms()).unwrap();
    s.act("cancel", id).unwrap();
    s.assert_only_stage_actions_work(id, other);
    s.assert_neighbour_is_whole(other);
}

#[test]
fn a_timeout_applies_only_once() {
    let s = setup();
    let other = s.neighbour();
    let id = s.proposed(&[CLAIMED]);
    s.wait(RESPONSE);
    s.timeout(id).unwrap();
    // The dispute has its own window: a second call cannot skip it.
    assert_eq!(s.timeout(id), Err(Error::TooEarly));
    s.wait(DECISION);
    s.timeout(id).unwrap();
    let after = s.snapshot([id, other]);
    assert_eq!(s.timeout(id), Err(Error::WrongStatus));
    assert_eq!(s.snapshot([id, other]), after);
    s.assert_neighbour_is_whole(other);
}

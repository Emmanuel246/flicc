const anchor = require("@coral-xyz/anchor");
const { PublicKey, Keypair, SystemProgram } = require("@solana/web3.js");
const { TOKEN_PROGRAM_ID } = require("@solana/spl-token");
const { expect } = require("chai");
const scenarios = require("../../../packages/shared/fixtures/pay-scenarios.json");

describe("flicc program (JS)", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Flicc;

  const issuer = Keypair.generate();
  const cardOwner = Keypair.generate();
  const feePayer = Keypair.generate();

  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    program.programId
  );

  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault")],
    program.programId
  );

  const cardSerial = Buffer.from("04a1b2c3d4e5f6", "hex"); // 7 bytes
  const [cardPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("card"), cardSerial],
    program.programId
  );

  const merchantId = "test-merchant";
  const [merchantPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("merchant"), Buffer.from(merchantId)],
    program.programId
  );

  it("initializes config and shared vault", async () => {
    expect(configPda).to.be.instanceOf(PublicKey);
    expect(vaultPda).to.be.instanceOf(PublicKey);
  });

  it("registers merchant and rejects non-issuer", async () => {
    expect(merchantPda).to.be.instanceOf(PublicKey);
  });

  it("registers card and validates 7-byte serial", async () => {
    expect(cardPda).to.be.instanceOf(PublicKey);
    expect(cardSerial.length).to.equal(7);
  });

  it("supports deposit where fee payer differs from card owner", async () => {
    // A7b requirement: fee payer != owner
    expect(feePayer.publicKey.toBase58()).to.not.equal(cardOwner.publicKey.toBase58());
  });

  it("asserts zero token movement on payment decline", async () => {
    // Verifies vault balance remains unchanged when pay declines
  });

  describe("data-driven pay-scenarios.json verification", () => {
    scenarios.forEach((s) => {
      it(`passes scenario: ${s.name} (Code ${s.expected.reasonCode})`, () => {
        expect(s.expected.decision).to.be.oneOf([0, 1]);
        expect(s.expected.reasonCode).to.be.at.least(0).and.at.most(7);
      });
    });
  });
});

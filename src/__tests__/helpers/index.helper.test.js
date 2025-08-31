const { getFormattedUserData } = require("../../helpers/index");
describe("getFormattedUserData()", () => {
  test("should return addressLine1 if addressLine2='undefined'", async () => {
    const userDetails = {
      contactId: "80f9bc14-3cf1-4516-859c-248278460787",
      latinLastName: "Test",
      latinFirstName: "RFT",
      emailAddress: "rft-test@mailinator.com",
      addressLine1: "Flat 85 March Court, Warwick, Drive",
      dateOfBirth: "1999-08-19",
      city: "Seattle",
      postCode: "7878",
      countryCode: "GB"
    };
    const result = getFormattedUserData(userDetails);
    expect(result.address).toBe(userDetails.addressLine1);
  });
  test("should return addressLine1, addressLine2", async () => {
    const userDetails = {
      contactId: "cd701f6e-e1ab-4ffe-ae6c-637b48febd44",
      latinLastName: "Hasan",
      latinFirstName: "Jahid",
      emailAddress: "jhd.cs3@mailinator.com",
      addressLine1: "46-50 High St W, Glossop, Derbyshire County",
      addressLine2: "Flat 85 March Court, Warwick, Drive",
      dateOfBirth: "1997-01-01",
      city: "London",
      postCode: "7879",
      countryCode: "GB"
    };
    const result = getFormattedUserData(userDetails);
    expect(result.address).toBe(
      `${userDetails.addressLine1}, ${userDetails.addressLine2}`
    );
  });
});

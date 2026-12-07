export interface TrustedFeedKey {
	name: string;
	publicKeyPem: string;
}

export const TRUSTED_FEED_KEYS: readonly TrustedFeedKey[] = [
	{
		name: "current",
		publicKeyPem: "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAHO9UB1RAFnnqk2ielNzT3k1oBINtBX1ybOVAkUuGJYY=\n-----END PUBLIC KEY-----\n",
	},
	{
		name: "spare",
		publicKeyPem: "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAxl2qVi12GU4sesC6POR8FtS7Jj89+mpDB96zzm2cbGg=\n-----END PUBLIC KEY-----\n",
	},
];

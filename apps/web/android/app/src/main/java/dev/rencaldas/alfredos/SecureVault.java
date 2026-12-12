package dev.rencaldas.alfredos;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.spec.MGF1ParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PSource;
import javax.crypto.spec.SecretKeySpec;

/**
 * Cofre da sessão protegido por biometria.
 *
 * Um par RSA fica no Android Keystore. A chave privada só funciona depois da digital (uma autorização
 * por uso, via BiometricPrompt) e é invalidada se uma digital nova for cadastrada. A pública grava sem
 * pedir nada: cada gravação sorteia uma chave AES-256, cifra o texto com AES-GCM e embrulha a chave
 * AES com RSA-OAEP. Assim, a sessão pode ser renovada em segundo plano, mas só é lida com a digital.
 */
final class SecureVault {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "alfredos_vault_v1";
    private static final String PREFS = "alfredos_vault";
    private static final String BLOB = "blob";
    private static final String RSA = "RSA/ECB/OAEPWithSHA-256AndMGF1Padding";
    private static final String AES = "AES/GCM/NoPadding";
    // O Keystore só aceita MGF1 com SHA-1 na decifragem; o resumo principal continua SHA-256.
    private static final OAEPParameterSpec OAEP =
        new OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT);

    private final SharedPreferences prefs;

    SecureVault(Context context) {
        prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    boolean hasData() {
        return prefs.contains(BLOB);
    }

    void clear() {
        prefs.edit().remove(BLOB).apply();
    }

    /** Apaga o conteúdo e a chave (usado quando a chave foi invalidada). */
    void reset() {
        clear();
        try {
            keyStore().deleteEntry(ALIAS);
        } catch (Exception ignored) {
            // Sem chave para apagar.
        }
    }

    void write(String value) throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        SecretKey key = generator.generateKey();

        Cipher gcm = Cipher.getInstance(AES);
        gcm.init(Cipher.ENCRYPT_MODE, key);
        byte[] iv = gcm.getIV();
        byte[] body = gcm.doFinal(value.getBytes(StandardCharsets.UTF_8));

        Cipher rsa = Cipher.getInstance(RSA);
        rsa.init(Cipher.ENCRYPT_MODE, publicKey(), OAEP);
        byte[] wrapped = rsa.doFinal(key.getEncoded());

        prefs.edit().putString(BLOB, encode(wrapped) + "." + encode(iv) + "." + encode(body)).apply();
    }

    /** Cifra RSA pronta para decifrar; precisa ser autorizada pela digital antes do uso. */
    Cipher decryptCipher() throws Exception {
        PrivateKey key = (PrivateKey) keyStore().getKey(ALIAS, null);
        if (key == null) throw new IllegalStateException("Sem chave no cofre");
        Cipher rsa = Cipher.getInstance(RSA);
        rsa.init(Cipher.DECRYPT_MODE, key, OAEP);
        return rsa;
    }

    String read(Cipher authorizedRsa) throws Exception {
        String[] parts = prefs.getString(BLOB, "").split("\\.");
        if (parts.length != 3) throw new IllegalStateException("Cofre vazio");
        byte[] key = authorizedRsa.doFinal(decode(parts[0]));
        Cipher gcm = Cipher.getInstance(AES);
        gcm.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, decode(parts[1])));
        return new String(gcm.doFinal(decode(parts[2])), StandardCharsets.UTF_8);
    }

    private PublicKey publicKey() throws Exception {
        KeyStore store = keyStore();
        if (!store.containsAlias(ALIAS)) generateKeyPair();
        PublicKey stored = store.getCertificate(ALIAS).getPublicKey();
        // Cópia fora do Keystore: cifrar com a pública não exige autenticação.
        return KeyFactory.getInstance(stored.getAlgorithm()).generatePublic(new X509EncodedKeySpec(stored.getEncoded()));
    }

    private void generateKeyPair() throws Exception {
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(2048)
            .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        }
        KeyPairGenerator generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, KEYSTORE);
        generator.initialize(spec.build());
        generator.generateKeyPair();
    }

    private static KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return store;
    }

    private static String encode(byte[] bytes) {
        return Base64.encodeToString(bytes, Base64.NO_WRAP);
    }

    private static byte[] decode(String text) {
        return Base64.decode(text, Base64.NO_WRAP);
    }
}

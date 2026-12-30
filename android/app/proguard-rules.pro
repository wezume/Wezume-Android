# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# Libraries without their own R8 rules. Nitro (incl. the audio recorder) and
# the camera are reached from C++/JNI by name, so keep them whole.
-keep class com.margelo.nitro.** { *; }
-keep class com.mrousavy.camera.** { *; }
-keep class com.brentvatne.** { *; }
-keep class androidx.media3.** { *; }

# Our own native module (screen protection).
-keep class com.vprofile.SecureScreen* { *; }
